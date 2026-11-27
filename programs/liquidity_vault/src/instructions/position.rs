//! Неделя 13: позиция vault в CLMM-пуле Raydium — открыть, собрать комиссии, закрыть.
//! Все действия — только администратор; подписывают PDA vault / PDA authority.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::program::invoke_signed;
use anchor_lang::system_program;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

use crate::errors::VaultError;
use crate::raydium::*;
use crate::state::*;

/// Сколько SOL держать на PDA authority: рента NFT, personal_position и, если нужно, новых tick arrays.
const AUTHORITY_MIN_LAMPORTS: u64 = 200_000_000;

// ---------------------------------------------------------------- общие аккаунты

#[derive(Accounts)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(has_one = admin @ VaultError::NotAdmin, has_one = base_mint, has_one = base_reserve)]
    pub vault: Box<Account<'info, Vault>>,

    #[account(
        mut,
        seeds = [STRATEGY_SEED, vault.key().as_ref()],
        bump = strategy.bump,
        has_one = vault,
        has_one = quote_mint,
        has_one = quote_reserve,
        constraint = strategy.pool == pool_state.key() @ VaultError::WrongPool,
    )]
    pub strategy: Box<Account<'info, Strategy>>,

    #[account(
        init_if_needed,
        payer = admin,
        space = 8 + VaultPosition::INIT_SPACE,
        seeds = [POSITION_SEED, vault.key().as_ref()],
        bump,
    )]
    pub position: Box<Account<'info, VaultPosition>>,

    /// PDA без данных: платит ренту в Raydium и подписывает перевод из рабочих счетов.
    #[account(mut, seeds = [AUTHORITY_SEED, vault.key().as_ref()], bump)]
    pub authority: SystemAccount<'info>,

    pub base_mint: Box<InterfaceAccount<'info, Mint>>,
    pub quote_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut)]
    pub base_reserve: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub quote_reserve: Box<InterfaceAccount<'info, TokenAccount>>,

    /// Рабочие счета authority: сюда vault переводит максимум для позиции, остаток возвращается.
    #[account(
        init_if_needed,
        payer = admin,
        seeds = [WORK_SEED, vault.key().as_ref(), base_mint.key().as_ref()],
        bump,
        token::mint = base_mint,
        token::authority = authority,
        token::token_program = token_program,
    )]
    pub work_base: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        init_if_needed,
        payer = admin,
        seeds = [WORK_SEED, vault.key().as_ref(), quote_mint.key().as_ref()],
        bump,
        token::mint = quote_mint,
        token::authority = authority,
        token::token_program = token_program,
    )]
    pub work_quote: Box<InterfaceAccount<'info, TokenAccount>>,

    /// CHECK: адрес Raydium CLMM.
    #[account(address = CLMM_PROGRAM_ID)]
    pub clmm_program: UncheckedAccount<'info>,
    /// CHECK: пул из стратегии.
    #[account(mut)]
    pub pool_state: UncheckedAccount<'info>,
    /// CHECK: устаревший аккаунт Raydium, не проверяется им.
    pub protocol_position: UncheckedAccount<'info>,
    /// CHECK: PDA Raydium ["tick_array", pool, start]; проверяет Raydium.
    #[account(mut)]
    pub tick_array_lower: UncheckedAccount<'info>,
    /// CHECK: см. выше.
    #[account(mut)]
    pub tick_array_upper: UncheckedAccount<'info>,
    /// CHECK: создаётся Raydium, PDA ["position", nft_mint].
    #[account(mut)]
    pub personal_position: UncheckedAccount<'info>,
    /// Новый mint NFT позиции — ключ генерирует клиент и подписывает им транзакцию.
    #[account(mut)]
    pub position_nft_mint: Signer<'info>,
    /// CHECK: ATA authority для NFT (Token-2022), создаёт Raydium.
    #[account(mut)]
    pub position_nft_account: UncheckedAccount<'info>,
    /// CHECK: сверяется с pool_state.
    #[account(mut)]
    pub pool_vault_base: UncheckedAccount<'info>,
    /// CHECK: сверяется с pool_state.
    #[account(mut)]
    pub pool_vault_quote: UncheckedAccount<'info>,

    pub token_program: Interface<'info, TokenInterface>,
    /// CHECK: Token-2022.
    #[account(address = anchor_spl::token_2022::ID)]
    pub token_program_2022: UncheckedAccount<'info>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
    // remaining_accounts: [tick array bitmap extension]
}

#[allow(clippy::too_many_arguments)]
pub fn open_position_handler<'info>(
    mut ctx: Context<'info, OpenPosition<'info>>,
    tick_lower: i32,
    tick_upper: i32,
    tick_array_lower_start: i32,
    tick_array_upper_start: i32,
    liquidity: u128,
    amount_base_max: u64,
    amount_quote_max: u64,
) -> Result<()> {
    require!(!ctx.accounts.position.is_open, VaultError::PositionAlreadyOpen);
    require!(liquidity > 0 && tick_lower < tick_upper, VaultError::ZeroAmount);
    let a = &ctx.accounts;
    let pool = read_pool(&a.pool_state.to_account_info())?;
    let base_is_0 = pool.mint_0 == a.base_mint.key();
    check_pool_vaults(&pool, base_is_0, &a.pool_vault_base, &a.pool_vault_quote)?;

    // 1. Пополняем authority SOL для ренты (платит админ).
    let have = a.authority.lamports();
    if have < AUTHORITY_MIN_LAMPORTS {
        system_program::transfer(
            CpiContext::new(
                a.system_program.key(),
                system_program::Transfer { from: a.admin.to_account_info(), to: a.authority.to_account_info() },
            ),
            AUTHORITY_MIN_LAMPORTS - have,
        )?;
    }

    // 2. vault → рабочие счета (подписывает PDA vault).
    let base_mint_key = a.base_mint.key();
    let vault_seeds: &[&[u8]] = &[VAULT_SEED, base_mint_key.as_ref(), &[a.vault.bump]];
    move_tokens(&a.token_program, &a.base_reserve, &a.base_mint, &a.work_base, a.vault.to_account_info(), vault_seeds, amount_base_max)?;
    move_tokens(&a.token_program, &a.quote_reserve, &a.quote_mint, &a.work_quote, a.vault.to_account_info(), vault_seeds, amount_quote_max)?;

    // 3. CPI open_position_with_token22_nft: payer и владелец NFT — PDA authority.
    let (acc0, acc1, pv0, pv1, m0, m1, max0, max1) = if base_is_0 {
        (&a.work_base, &a.work_quote, &a.pool_vault_base, &a.pool_vault_quote, &a.base_mint, &a.quote_mint, amount_base_max, amount_quote_max)
    } else {
        (&a.work_quote, &a.work_base, &a.pool_vault_quote, &a.pool_vault_base, &a.quote_mint, &a.base_mint, amount_quote_max, amount_base_max)
    };
    let mut data = IX_OPEN_POSITION_T22.to_vec();
    data.extend_from_slice(&tick_lower.to_le_bytes());
    data.extend_from_slice(&tick_upper.to_le_bytes());
    data.extend_from_slice(&tick_array_lower_start.to_le_bytes());
    data.extend_from_slice(&tick_array_upper_start.to_le_bytes());
    data.extend_from_slice(&liquidity.to_le_bytes());
    data.extend_from_slice(&max0.to_le_bytes());
    data.extend_from_slice(&max1.to_le_bytes());
    data.push(0); // with_metadata = false
    data.push(0); // base_flag = None

    let auth = a.authority.to_account_info();
    let mut metas = vec![
        signer_meta(&auth, true),
        meta(&auth, false),
        signer_meta(&a.position_nft_mint.to_account_info(), true),
        meta(&a.position_nft_account, true),
        meta(&a.pool_state, true),
        meta(&a.protocol_position, false),
        meta(&a.tick_array_lower, true),
        meta(&a.tick_array_upper, true),
        meta(&a.personal_position, true),
        meta(&acc0.to_account_info(), true),
        meta(&acc1.to_account_info(), true),
        meta(pv0, true),
        meta(pv1, true),
        meta(&a.rent.to_account_info(), false),
        meta(&a.system_program.to_account_info(), false),
        meta(&a.token_program.to_account_info(), false),
        meta(&a.associated_token_program.to_account_info(), false),
        meta(&a.token_program_2022, false),
        meta(&m0.to_account_info(), false),
        meta(&m1.to_account_info(), false),
    ];
    let mut infos = vec![
        auth.clone(),
        auth.clone(),
        a.position_nft_mint.to_account_info(),
        a.position_nft_account.to_account_info(),
        a.pool_state.to_account_info(),
        a.protocol_position.to_account_info(),
        a.tick_array_lower.to_account_info(),
        a.tick_array_upper.to_account_info(),
        a.personal_position.to_account_info(),
        acc0.to_account_info(),
        acc1.to_account_info(),
        pv0.to_account_info(),
        pv1.to_account_info(),
        a.rent.to_account_info(),
        a.system_program.to_account_info(),
        a.token_program.to_account_info(),
        a.associated_token_program.to_account_info(),
        a.token_program_2022.to_account_info(),
        m0.to_account_info(),
        m1.to_account_info(),
    ];
    for acc in ctx.remaining_accounts.iter() {
        metas.push(meta(acc, true));
        infos.push(acc.clone());
    }
    let vault_key = a.vault.key();
    let auth_seeds: &[&[u8]] = &[AUTHORITY_SEED, vault_key.as_ref(), &[ctx.bumps.authority]];
    invoke_signed(&ix(data, metas), &infos, &[auth_seeds])?;

    // 4. Остаток с рабочих счетов — обратно в хранилища vault (подписывает authority).
    let a = &mut ctx.accounts;
    a.work_base.reload()?;
    a.work_quote.reload()?;
    let (left_base, left_quote) = (a.work_base.amount, a.work_quote.amount);
    move_tokens(&a.token_program, &a.work_base, &a.base_mint, &a.base_reserve, a.authority.to_account_info(), auth_seeds, left_base)?;
    move_tokens(&a.token_program, &a.work_quote, &a.quote_mint, &a.quote_reserve, a.authority.to_account_info(), auth_seeds, left_quote)?;

    let p = &mut a.position;
    p.vault = vault_key;
    p.nft_mint = a.position_nft_mint.key();
    p.tick_lower = tick_lower;
    p.tick_upper = tick_upper;
    p.liquidity = liquidity;
    p.is_open = true;
    p.opened_count = p.opened_count.saturating_add(1);
    p.bump = ctx.bumps.position;
    a.strategy.locked = true;

    emit!(PositionOpened {
        nft_mint: p.nft_mint,
        tick_lower,
        tick_upper,
        liquidity,
        base_used: amount_base_max - left_base,
        quote_used: amount_quote_max - left_quote,
    });
    Ok(())
}

// ---------------------------------------------------------------- сбор комиссий и закрытие

#[derive(Accounts)]
pub struct ManagePosition<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(has_one = admin @ VaultError::NotAdmin, has_one = base_mint, has_one = base_reserve)]
    pub vault: Box<Account<'info, Vault>>,

    #[account(
        mut,
        seeds = [STRATEGY_SEED, vault.key().as_ref()],
        bump = strategy.bump,
        has_one = vault,
        has_one = quote_mint,
        has_one = quote_reserve,
        constraint = strategy.pool == pool_state.key() @ VaultError::WrongPool,
    )]
    pub strategy: Box<Account<'info, Strategy>>,

    #[account(
        mut,
        seeds = [POSITION_SEED, vault.key().as_ref()],
        bump = position.bump,
        has_one = vault,
        constraint = position.is_open @ VaultError::PositionNotOpen,
        constraint = position.nft_mint == position_nft_mint.key() @ VaultError::WrongPool,
    )]
    pub position: Box<Account<'info, VaultPosition>>,

    #[account(mut, seeds = [AUTHORITY_SEED, vault.key().as_ref()], bump)]
    pub authority: SystemAccount<'info>,

    pub base_mint: Box<InterfaceAccount<'info, Mint>>,
    pub quote_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut)]
    pub base_reserve: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub quote_reserve: Box<InterfaceAccount<'info, TokenAccount>>,

    /// CHECK: адрес Raydium CLMM.
    #[account(address = CLMM_PROGRAM_ID)]
    pub clmm_program: UncheckedAccount<'info>,
    /// CHECK: пул из стратегии.
    #[account(mut)]
    pub pool_state: UncheckedAccount<'info>,
    /// CHECK: устаревший аккаунт Raydium.
    pub protocol_position: UncheckedAccount<'info>,
    /// CHECK: проверяет Raydium (pool_id в tick array).
    #[account(mut)]
    pub tick_array_lower: UncheckedAccount<'info>,
    /// CHECK: см. выше.
    #[account(mut)]
    pub tick_array_upper: UncheckedAccount<'info>,
    /// CHECK: PDA Raydium ["position", nft_mint].
    #[account(mut)]
    pub personal_position: UncheckedAccount<'info>,
    /// CHECK: mint NFT позиции (сверяется с position.nft_mint).
    #[account(mut)]
    pub position_nft_mint: UncheckedAccount<'info>,
    /// CHECK: ATA authority с NFT; Raydium проверяет владельца и количество.
    #[account(mut)]
    pub position_nft_account: UncheckedAccount<'info>,
    /// CHECK: сверяется с pool_state.
    #[account(mut)]
    pub pool_vault_base: UncheckedAccount<'info>,
    /// CHECK: сверяется с pool_state.
    #[account(mut)]
    pub pool_vault_quote: UncheckedAccount<'info>,

    pub token_program: Interface<'info, TokenInterface>,
    /// CHECK: Token-2022.
    #[account(address = anchor_spl::token_2022::ID)]
    pub token_program_2022: UncheckedAccount<'info>,
    /// CHECK: Memo program.
    #[account(address = MEMO_PROGRAM_ID)]
    pub memo_program: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    // remaining_accounts: [tick array bitmap extension]
}

/// CPI decrease_liquidity_v2: токены и комиссии сразу идут в хранилища vault.
/// Возвращает (получено base, получено quote).
fn decrease<'info>(ctx: &Context<'info, ManagePosition<'info>>, liquidity: u128, min_base: u64, min_quote: u64) -> Result<(u64, u64)> {
    let a = &ctx.accounts;
    let pool = read_pool(&a.pool_state.to_account_info())?;
    let base_is_0 = pool.mint_0 == a.base_mint.key();
    check_pool_vaults(&pool, base_is_0, &a.pool_vault_base, &a.pool_vault_quote)?;
    let (pv0, pv1, r0, r1, m0, m1, min0, min1) = if base_is_0 {
        (&a.pool_vault_base, &a.pool_vault_quote, &a.base_reserve, &a.quote_reserve, &a.base_mint, &a.quote_mint, min_base, min_quote)
    } else {
        (&a.pool_vault_quote, &a.pool_vault_base, &a.quote_reserve, &a.base_reserve, &a.quote_mint, &a.base_mint, min_quote, min_base)
    };
    let (base_before, quote_before) = (a.base_reserve.amount, a.quote_reserve.amount);

    let mut data = IX_DECREASE_LIQUIDITY_V2.to_vec();
    data.extend_from_slice(&liquidity.to_le_bytes());
    data.extend_from_slice(&min0.to_le_bytes());
    data.extend_from_slice(&min1.to_le_bytes());

    let auth = a.authority.to_account_info();
    let mut metas = vec![
        signer_meta(&auth, false),
        meta(&a.position_nft_account, false),
        meta(&a.personal_position, true),
        meta(&a.pool_state, true),
        meta(&a.protocol_position, false),
        meta(pv0, true),
        meta(pv1, true),
        meta(&a.tick_array_lower, true),
        meta(&a.tick_array_upper, true),
        meta(&r0.to_account_info(), true),
        meta(&r1.to_account_info(), true),
        meta(&a.token_program.to_account_info(), false),
        meta(&a.token_program_2022, false),
        meta(&a.memo_program, false),
        meta(&m0.to_account_info(), false),
        meta(&m1.to_account_info(), false),
    ];
    let mut infos = vec![
        auth,
        a.position_nft_account.to_account_info(),
        a.personal_position.to_account_info(),
        a.pool_state.to_account_info(),
        a.protocol_position.to_account_info(),
        pv0.to_account_info(),
        pv1.to_account_info(),
        a.tick_array_lower.to_account_info(),
        a.tick_array_upper.to_account_info(),
        r0.to_account_info(),
        r1.to_account_info(),
        a.token_program.to_account_info(),
        a.token_program_2022.to_account_info(),
        a.memo_program.to_account_info(),
        m0.to_account_info(),
        m1.to_account_info(),
    ];
    for acc in ctx.remaining_accounts.iter() {
        metas.push(meta(acc, true));
        infos.push(acc.clone());
    }
    let vault_key = a.vault.key();
    let auth_seeds: &[&[u8]] = &[AUTHORITY_SEED, vault_key.as_ref(), &[ctx.bumps.authority]];
    invoke_signed(&ix(data, metas), &infos, &[auth_seeds])?;

    let base_after = token_amount(&a.base_reserve.to_account_info())?;
    let quote_after = token_amount(&a.quote_reserve.to_account_info())?;
    Ok((base_after - base_before, quote_after - quote_before))
}

pub fn collect_fees_handler<'info>(mut ctx: Context<'info, ManagePosition<'info>>) -> Result<()> {
    // decrease_liquidity_v2 с liquidity = 0 — только забрать накопленные комиссии
    let (fee_base, fee_quote) = decrease(&ctx, 0, 0, 0)?;
    let p = &mut ctx.accounts.position;
    p.fees_base_total = p.fees_base_total.saturating_add(fee_base);
    p.fees_quote_total = p.fees_quote_total.saturating_add(fee_quote);
    emit!(FeesCollected { fee_base, fee_quote });
    Ok(())
}

pub fn close_position_handler<'info>(mut ctx: Context<'info, ManagePosition<'info>>, min_base: u64, min_quote: u64) -> Result<()> {
    // 1. Вывести всю ликвидность (вместе с остатком комиссий) — минимумы защищают от slippage.
    let liquidity = ctx.accounts.position.liquidity;
    let (got_base, got_quote) = decrease(&ctx, liquidity, min_base, min_quote)?;

    // 2. CPI close_position: сжечь NFT, закрыть personal_position (рента возвращается authority).
    let a = &ctx.accounts;
    let auth = a.authority.to_account_info();
    let metas = vec![
        signer_meta(&auth, true),
        meta(&a.position_nft_mint, true),
        meta(&a.position_nft_account, true),
        meta(&a.personal_position, true),
        meta(&a.system_program.to_account_info(), false),
        meta(&a.token_program_2022, false),
    ];
    let infos = vec![
        auth,
        a.position_nft_mint.to_account_info(),
        a.position_nft_account.to_account_info(),
        a.personal_position.to_account_info(),
        a.system_program.to_account_info(),
        a.token_program_2022.to_account_info(),
    ];
    let vault_key = a.vault.key();
    let auth_seeds: &[&[u8]] = &[AUTHORITY_SEED, vault_key.as_ref(), &[ctx.bumps.authority]];
    invoke_signed(&ix(IX_CLOSE_POSITION.to_vec(), metas), &infos, &[auth_seeds])?;

    let quote_left = token_amount(&a.quote_reserve.to_account_info())?;
    let a = &mut ctx.accounts;
    a.position.is_open = false;
    a.position.liquidity = 0;
    a.strategy.locked = quote_left > 0;
    emit!(PositionClosed { liquidity, got_base, got_quote });
    Ok(())
}

// ---------------------------------------------------------------- помощники

fn check_pool_vaults(pool: &PoolView, base_is_0: bool, pv_base: &AccountInfo, pv_quote: &AccountInfo) -> Result<()> {
    let (b, q) = if base_is_0 { (pool.vault_0, pool.vault_1) } else { (pool.vault_1, pool.vault_0) };
    require_keys_eq!(pv_base.key(), b, VaultError::WrongPool);
    require_keys_eq!(pv_quote.key(), q, VaultError::WrongPool);
    Ok(())
}

fn token_amount(acc: &AccountInfo) -> Result<u64> {
    let d = acc.try_borrow_data()?;
    Ok(u64::from_le_bytes(d[64..72].try_into().unwrap()))
}

fn move_tokens<'info>(
    token_program: &Interface<'info, TokenInterface>,
    from: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    to: &InterfaceAccount<'info, TokenAccount>,
    authority: AccountInfo<'info>,
    seeds: &[&[u8]],
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    token_interface::transfer_checked(
        CpiContext::new(
            token_program.key(),
            TransferChecked {
                from: from.to_account_info(),
                mint: mint.to_account_info(),
                to: to.to_account_info(),
                authority,
            },
        )
        .with_signer(&[seeds]),
        amount,
        mint.decimals,
    )
}

#[event]
pub struct PositionOpened {
    pub nft_mint: Pubkey,
    pub tick_lower: i32,
    pub tick_upper: i32,
    pub liquidity: u128,
    pub base_used: u64,
    pub quote_used: u64,
}

#[event]
pub struct FeesCollected {
    pub fee_base: u64,
    pub fee_quote: u64,
}

#[event]
pub struct PositionClosed {
    pub liquidity: u128,
    pub got_base: u64,
    pub got_quote: u64,
}
