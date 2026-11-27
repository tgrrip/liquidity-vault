use anchor_lang::prelude::*;
use anchor_lang::solana_program::program::invoke_signed;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::errors::VaultError;
use crate::raydium::*;
use crate::state::*;

/// Неделя 12. Vault меняет токены через CLMM-пул Raydium (CPI swap_v2).
/// Запускает только администратор, подписывает обмен программа за PDA vault.
#[derive(Accounts)]
pub struct Swap<'info> {
    pub admin: Signer<'info>,

    #[account(has_one = admin @ VaultError::NotAdmin, has_one = base_mint, has_one = base_reserve)]
    pub vault: Account<'info, Vault>,

    #[account(
        mut,
        seeds = [STRATEGY_SEED, vault.key().as_ref()],
        bump = strategy.bump,
        has_one = vault,
        has_one = quote_mint,
        has_one = quote_reserve,
        constraint = strategy.pool == pool_state.key() @ VaultError::WrongPool,
    )]
    pub strategy: Account<'info, Strategy>,

    /// CHECK: PDA позиции (неделя 13); может не существовать. Нужен, чтобы верно выставить locked.
    #[account(seeds = [POSITION_SEED, vault.key().as_ref()], bump)]
    pub position: UncheckedAccount<'info>,

    pub base_mint: Box<InterfaceAccount<'info, Mint>>,
    pub quote_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut)]
    pub base_reserve: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub quote_reserve: Box<InterfaceAccount<'info, TokenAccount>>,

    /// CHECK: адрес Raydium CLMM.
    #[account(address = CLMM_PROGRAM_ID)]
    pub clmm_program: UncheckedAccount<'info>,
    /// CHECK: сверяется с pool_state.amm_config.
    pub amm_config: UncheckedAccount<'info>,
    /// CHECK: пул из стратегии; владелец проверяется в read_pool.
    #[account(mut)]
    pub pool_state: UncheckedAccount<'info>,
    /// CHECK: хранилища пула сверяются с pool_state.
    #[account(mut)]
    pub pool_vault_base: UncheckedAccount<'info>,
    /// CHECK: см. выше.
    #[account(mut)]
    pub pool_vault_quote: UncheckedAccount<'info>,
    /// CHECK: сверяется с pool_state.observation_key.
    #[account(mut)]
    pub observation_state: UncheckedAccount<'info>,

    pub token_program: Interface<'info, TokenInterface>,
    /// CHECK: Token-2022 (Raydium требует аккаунт даже для обычных токенов).
    #[account(address = anchor_spl::token_2022::ID)]
    pub token_program_2022: UncheckedAccount<'info>,
    /// CHECK: Memo program.
    #[account(address = MEMO_PROGRAM_ID)]
    pub memo_program: UncheckedAccount<'info>,
    // remaining_accounts: tick array bitmap extension, затем tick arrays (их подбирает клиент через SDK)
}

pub fn swap_handler<'info>(
    ctx: Context<'info, Swap<'info>>,
    amount_in: u64,
    min_amount_out: u64,
    base_to_quote: bool,
) -> Result<()> {
    require!(amount_in > 0, VaultError::ZeroAmount);
    let a = &ctx.accounts;

    // сверяем аккаунты пула с тем, что записано в самом пуле
    let pool = read_pool(&a.pool_state.to_account_info())?;
    require_keys_eq!(a.amm_config.key(), pool.amm_config, VaultError::WrongPool);
    require_keys_eq!(a.observation_state.key(), pool.observation, VaultError::WrongPool);
    let base_is_0 = pool.mint_0 == a.base_mint.key();
    let (pv_base, pv_quote) = if base_is_0 { (pool.vault_0, pool.vault_1) } else { (pool.vault_1, pool.vault_0) };
    require_keys_eq!(a.pool_vault_base.key(), pv_base, VaultError::WrongPool);
    require_keys_eq!(a.pool_vault_quote.key(), pv_quote, VaultError::WrongPool);

    let (in_acc, out_acc, in_vault, out_vault, in_mint, out_mint) = if base_to_quote {
        (
            a.base_reserve.to_account_info(),
            a.quote_reserve.to_account_info(),
            a.pool_vault_base.to_account_info(),
            a.pool_vault_quote.to_account_info(),
            a.base_mint.to_account_info(),
            a.quote_mint.to_account_info(),
        )
    } else {
        (
            a.quote_reserve.to_account_info(),
            a.base_reserve.to_account_info(),
            a.pool_vault_quote.to_account_info(),
            a.pool_vault_base.to_account_info(),
            a.quote_mint.to_account_info(),
            a.base_mint.to_account_info(),
        )
    };
    let out_before = if base_to_quote { a.quote_reserve.amount } else { a.base_reserve.amount };

    // данные swap_v2: amount, other_amount_threshold (минимум на выходе), sqrt_price_limit (0 = без лимита), is_base_input
    let mut data = IX_SWAP_V2.to_vec();
    data.extend_from_slice(&amount_in.to_le_bytes());
    data.extend_from_slice(&min_amount_out.to_le_bytes());
    data.extend_from_slice(&0u128.to_le_bytes());
    data.push(1);

    let vault_info = a.vault.to_account_info();
    let mut metas = vec![
        signer_meta(&vault_info, false),
        meta(&a.amm_config, false),
        meta(&a.pool_state, true),
        meta(&in_acc, true),
        meta(&out_acc, true),
        meta(&in_vault, true),
        meta(&out_vault, true),
        meta(&a.observation_state, true),
        meta(&a.token_program.to_account_info(), false),
        meta(&a.token_program_2022, false),
        meta(&a.memo_program, false),
        meta(&in_mint, false),
        meta(&out_mint, false),
    ];
    let mut infos = vec![
        vault_info.clone(),
        a.amm_config.to_account_info(),
        a.pool_state.to_account_info(),
        in_acc,
        out_acc.clone(),
        in_vault,
        out_vault,
        a.observation_state.to_account_info(),
        a.token_program.to_account_info(),
        a.token_program_2022.to_account_info(),
        a.memo_program.to_account_info(),
        in_mint,
        out_mint,
    ];
    for acc in ctx.remaining_accounts.iter() {
        metas.push(meta(acc, true));
        infos.push(acc.clone());
    }

    let base_mint_key = a.base_mint.key();
    let seeds: &[&[u8]] = &[VAULT_SEED, base_mint_key.as_ref(), &[a.vault.bump]];
    // Если пул отдаёт меньше min_amount_out, Raydium отменяет всю транзакцию (защита от slippage).
    invoke_signed(&ix(data, metas), &infos, &[seeds])?;

    // перечитываем балансы после CPI
    let out_after = {
        let d = out_acc.try_borrow_data()?;
        u64::from_le_bytes(d[64..72].try_into().unwrap())
    };
    let received = out_after.checked_sub(out_before).ok_or(VaultError::MathOverflow)?;
    require!(received >= min_amount_out, VaultError::SlippageExceeded);

    ctx.accounts.quote_reserve.reload()?;
    let quote_left = ctx.accounts.quote_reserve.amount;
    let strategy = &mut ctx.accounts.strategy;
    // средства «в работе», если остался второй токен или открыта позиция
    strategy.locked = quote_left > 0 || position_is_open(&ctx.accounts.position)?;

    emit!(Swapped { base_to_quote, amount_in, received, min_amount_out, quote_reserve_after: quote_left });
    Ok(())
}

#[event]
pub struct Swapped {
    pub base_to_quote: bool,
    pub amount_in: u64,
    pub received: u64,
    pub min_amount_out: u64,
    pub quote_reserve_after: u64,
}

/// Открыта ли позиция vault (аккаунта может ещё не быть).
pub fn position_is_open(position: &AccountInfo) -> Result<bool> {
    if position.data_is_empty() {
        return Ok(false);
    }
    let p = VaultPosition::try_deserialize(&mut &position.try_borrow_data()?[..])?;
    Ok(p.is_open)
}
