use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token_interface::{self, Mint, MintTo, TokenAccount, TokenInterface, TransferChecked};

use crate::errors::VaultError;
use crate::math::shares_for_deposit;
use crate::state::*;

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(
        mut,
        has_one = base_mint,
        has_one = share_mint,
        has_one = base_reserve,
    )]
    pub vault: Account<'info, Vault>,

    #[account(
        mut,
        seeds = [MEMBER_SEED, vault.key().as_ref(), user.key().as_ref()],
        bump = member.bump,
        has_one = vault,
        constraint = member.owner == user.key(),
    )]
    pub member: Account<'info, Member>,

    /// CHECK: PDA стратегии; может ещё не существовать. Если есть и locked — операция запрещена.
    #[account(seeds = [STRATEGY_SEED, vault.key().as_ref()], bump)]
    pub strategy: UncheckedAccount<'info>,

    pub base_mint: InterfaceAccount<'info, Mint>,

    #[account(mut)]
    pub share_mint: InterfaceAccount<'info, Mint>,

    #[account(mut)]
    pub base_reserve: InterfaceAccount<'info, TokenAccount>,

    /// Откуда списываем базовый токен — кошелёк пользователя.
    #[account(
        mut,
        token::mint = base_mint,
        token::authority = user,
        token::token_program = token_program,
    )]
    pub user_base: InterfaceAccount<'info, TokenAccount>,

    /// Куда выпускаем share-токены; создаётся, если его ещё нет.
    #[account(
        init_if_needed,
        payer = user,
        associated_token::mint = share_mint,
        associated_token::authority = user,
        associated_token::token_program = token_program,
    )]
    pub user_shares: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn deposit_handler(ctx: Context<Deposit>, amount: u64) -> Result<()> {
    require!(amount > 0, VaultError::ZeroAmount);
    crate::instructions::set_pool::ensure_unlocked(&ctx.accounts.strategy)?;

    // 1. Считаем долю ДО перевода: сколько лежит в хранилище и сколько share уже выпущено.
    let total_assets = ctx.accounts.base_reserve.amount;
    let share_supply = ctx.accounts.share_mint.supply;
    let shares = shares_for_deposit(amount, total_assets, share_supply)?;
    require!(shares > 0, VaultError::ZeroAmount);

    // 2. Токены пользователя → хранилище. Подписывает сам пользователь.
    token_interface::transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.user_base.to_account_info(),
                mint: ctx.accounts.base_mint.to_account_info(),
                to: ctx.accounts.base_reserve.to_account_info(),
                authority: ctx.accounts.user.to_account_info(),
            },
        ),
        amount,
        ctx.accounts.base_mint.decimals,
    )?;

    // 3. Выпуск share-токенов. Подписывает программа от имени PDA vault.
    let base_mint_key = ctx.accounts.base_mint.key();
    let seeds: &[&[u8]] = &[VAULT_SEED, base_mint_key.as_ref(), &[ctx.accounts.vault.bump]];
    token_interface::mint_to(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            MintTo {
                mint: ctx.accounts.share_mint.to_account_info(),
                to: ctx.accounts.user_shares.to_account_info(),
                authority: ctx.accounts.vault.to_account_info(),
            },
        )
        .with_signer(&[seeds]),
        shares,
    )?;

    // 4. Учёт.
    let vault = &mut ctx.accounts.vault;
    vault.total_deposited = vault.total_deposited.checked_add(amount).ok_or(VaultError::MathOverflow)?;
    let member = &mut ctx.accounts.member;
    member.deposited = member.deposited.checked_add(amount).ok_or(VaultError::MathOverflow)?;

    emit!(Deposited {
        user: member.owner,
        amount,
        shares,
        total_assets_before: total_assets,
        share_supply_before: share_supply,
    });
    Ok(())
}

#[event]
pub struct Deposited {
    pub user: Pubkey,
    pub amount: u64,
    pub shares: u64,
    pub total_assets_before: u64,
    pub share_supply_before: u64,
}
