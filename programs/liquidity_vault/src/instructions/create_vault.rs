use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::state::*;

#[derive(Accounts)]
pub struct CreateVault<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    /// Токен, который vault будет принимать.
    pub base_mint: InterfaceAccount<'info, Mint>,

    #[account(
        init,
        payer = admin,
        space = 8 + Vault::INIT_SPACE,
        seeds = [VAULT_SEED, base_mint.key().as_ref()],
        bump,
    )]
    pub vault: Account<'info, Vault>,

    /// Share-токен: те же decimals, что у базового; mint authority — PDA vault.
    #[account(
        init,
        payer = admin,
        seeds = [SHARE_MINT_SEED, vault.key().as_ref()],
        bump,
        mint::decimals = base_mint.decimals,
        mint::authority = vault,
        mint::token_program = token_program,
    )]
    pub share_mint: InterfaceAccount<'info, Mint>,

    /// Хранилище базового токена; владелец — PDA vault.
    #[account(
        init,
        payer = admin,
        seeds = [RESERVE_SEED, vault.key().as_ref(), base_mint.key().as_ref()],
        bump,
        token::mint = base_mint,
        token::authority = vault,
        token::token_program = token_program,
    )]
    pub base_reserve: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

pub fn create_vault_handler(ctx: Context<CreateVault>) -> Result<()> {
    let vault = &mut ctx.accounts.vault;
    vault.admin = ctx.accounts.admin.key();
    vault.base_mint = ctx.accounts.base_mint.key();
    vault.share_mint = ctx.accounts.share_mint.key();
    vault.base_reserve = ctx.accounts.base_reserve.key();
    vault.total_deposited = 0;
    vault.member_count = 0;
    vault.bump = ctx.bumps.vault;
    vault.share_mint_bump = ctx.bumps.share_mint;
    vault.base_reserve_bump = ctx.bumps.base_reserve;

    msg!(
        "vault создан: base_mint={} share_mint={}",
        vault.base_mint,
        vault.share_mint
    );
    Ok(())
}
