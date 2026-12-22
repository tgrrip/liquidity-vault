//! Faucet тестового базового токена для демо: любой кошелёк один раз получает FAUCET_AMOUNT.
//! Токены лежат в отдельном хранилище ["faucet", vault] и не смешиваются с base_reserve,
//! поэтому faucet не влияет на цену share.

use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

use crate::errors::VaultError;
use crate::state::*;

/// Сколько целых токенов выдаёт faucet одному кошельку.
pub const FAUCET_AMOUNT: u64 = 100;

#[derive(Accounts)]
pub struct InitFaucet<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(has_one = admin @ VaultError::NotAdmin, has_one = base_mint)]
    pub vault: Account<'info, Vault>,

    pub base_mint: InterfaceAccount<'info, Mint>,

    /// Хранилище faucet; пополняется обычным переводом или mint_to от mint authority.
    #[account(
        init,
        payer = admin,
        seeds = [FAUCET_SEED, vault.key().as_ref()],
        bump,
        token::mint = base_mint,
        token::authority = vault,
        token::token_program = token_program,
    )]
    pub faucet_reserve: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

pub fn init_faucet_handler(_ctx: Context<InitFaucet>) -> Result<()> {
    Ok(())
}

#[derive(Accounts)]
pub struct ClaimTestTokens<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(has_one = base_mint)]
    pub vault: Account<'info, Vault>,

    pub base_mint: InterfaceAccount<'info, Mint>,

    #[account(mut, seeds = [FAUCET_SEED, vault.key().as_ref()], bump)]
    pub faucet_reserve: InterfaceAccount<'info, TokenAccount>,

    /// Отметка «уже получал»: второй claim упадёт на init — аккаунт уже существует.
    #[account(
        init,
        payer = user,
        space = 8 + FaucetClaim::INIT_SPACE,
        seeds = [CLAIM_SEED, vault.key().as_ref(), user.key().as_ref()],
        bump,
    )]
    pub claim: Account<'info, FaucetClaim>,

    #[account(
        init_if_needed,
        payer = user,
        associated_token::mint = base_mint,
        associated_token::authority = user,
        associated_token::token_program = token_program,
    )]
    pub user_base: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn claim_test_tokens_handler(ctx: Context<ClaimTestTokens>) -> Result<()> {
    let decimals = ctx.accounts.base_mint.decimals;
    let amount = FAUCET_AMOUNT
        .checked_mul(10u64.pow(decimals as u32))
        .ok_or(VaultError::MathOverflow)?;
    require!(ctx.accounts.faucet_reserve.amount >= amount, VaultError::FaucetEmpty);

    let base_mint_key = ctx.accounts.base_mint.key();
    let seeds: &[&[u8]] = &[VAULT_SEED, base_mint_key.as_ref(), &[ctx.accounts.vault.bump]];
    token_interface::transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.faucet_reserve.to_account_info(),
                mint: ctx.accounts.base_mint.to_account_info(),
                to: ctx.accounts.user_base.to_account_info(),
                authority: ctx.accounts.vault.to_account_info(),
            },
        )
        .with_signer(&[seeds]),
        amount,
        decimals,
    )?;

    let claim = &mut ctx.accounts.claim;
    claim.user = ctx.accounts.user.key();
    claim.amount = amount;
    claim.bump = ctx.bumps.claim;
    Ok(())
}
