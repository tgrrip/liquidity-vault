use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Burn, Mint, TokenAccount, TokenInterface, TransferChecked};

use crate::errors::VaultError;
use crate::math::assets_for_shares;
use crate::state::*;

#[derive(Accounts)]
pub struct Withdraw<'info> {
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

    /// Куда вернуть базовый токен.
    #[account(
        mut,
        token::mint = base_mint,
        token::authority = user,
        token::token_program = token_program,
    )]
    pub user_base: InterfaceAccount<'info, TokenAccount>,

    /// Откуда сжечь share-токены.
    #[account(
        mut,
        token::mint = share_mint,
        token::authority = user,
        token::token_program = token_program,
    )]
    pub user_shares: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
}

pub fn withdraw_handler(ctx: Context<Withdraw>, shares: u64) -> Result<()> {
    require!(shares > 0, VaultError::ZeroAmount);
    crate::instructions::set_pool::ensure_unlocked(&ctx.accounts.strategy)?;
    require!(ctx.accounts.user_shares.amount >= shares, VaultError::InsufficientShares);

    // 1. Сколько токенов положено: shares ÷ supply × всё, что лежит в хранилище.
    let total_assets = ctx.accounts.base_reserve.amount;
    let share_supply = ctx.accounts.share_mint.supply;
    let amount = assets_for_shares(shares, total_assets, share_supply)?;
    require!(amount > 0, VaultError::ZeroAmount);

    // 2. Сжигаем share пользователя. CPI в Token Program, подпись пользователя «передаётся» дальше.
    token_interface::burn(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            Burn {
                mint: ctx.accounts.share_mint.to_account_info(),
                from: ctx.accounts.user_shares.to_account_info(),
                authority: ctx.accounts.user.to_account_info(),
            },
        ),
        shares,
    )?;

    // 3. Отдаём токены из хранилища. CPI с подписью программы за PDA vault (invoke_signed).
    let base_mint_key = ctx.accounts.base_mint.key();
    let seeds: &[&[u8]] = &[VAULT_SEED, base_mint_key.as_ref(), &[ctx.accounts.vault.bump]];
    token_interface::transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.base_reserve.to_account_info(),
                mint: ctx.accounts.base_mint.to_account_info(),
                to: ctx.accounts.user_base.to_account_info(),
                authority: ctx.accounts.vault.to_account_info(),
            },
        )
        .with_signer(&[seeds]),
        amount,
        ctx.accounts.base_mint.decimals,
    )?;

    // 4. Учёт. Вывод может быть больше внесённого (доход) — тогда «внесено» обнуляется.
    let vault = &mut ctx.accounts.vault;
    vault.total_deposited = vault.total_deposited.saturating_sub(amount);
    let member = &mut ctx.accounts.member;
    member.deposited = member.deposited.saturating_sub(amount);

    emit!(Withdrawn {
        user: member.owner,
        shares,
        amount,
        total_assets_before: total_assets,
        share_supply_before: share_supply,
    });
    Ok(())
}

#[event]
pub struct Withdrawn {
    pub user: Pubkey,
    pub shares: u64,
    pub amount: u64,
    pub total_assets_before: u64,
    pub share_supply_before: u64,
}
