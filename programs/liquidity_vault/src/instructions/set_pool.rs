use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::errors::VaultError;
use crate::raydium::read_pool;
use crate::state::*;

/// Неделя 12. Привязать vault к CLMM-пулу и создать хранилище второго токена.
#[derive(Accounts)]
pub struct SetPool<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(has_one = admin @ VaultError::NotAdmin, has_one = base_mint)]
    pub vault: Account<'info, Vault>,

    #[account(
        init,
        payer = admin,
        space = 8 + Strategy::INIT_SPACE,
        seeds = [STRATEGY_SEED, vault.key().as_ref()],
        bump,
    )]
    pub strategy: Account<'info, Strategy>,

    /// CHECK: проверяем владельца (Raydium CLMM) и mint'ы вручную в read_pool.
    pub pool_state: UncheckedAccount<'info>,

    pub base_mint: InterfaceAccount<'info, Mint>,
    pub quote_mint: InterfaceAccount<'info, Mint>,

    #[account(
        init,
        payer = admin,
        seeds = [RESERVE_SEED, vault.key().as_ref(), quote_mint.key().as_ref()],
        bump,
        token::mint = quote_mint,
        token::authority = vault,
        token::token_program = token_program,
    )]
    pub quote_reserve: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

pub fn set_pool_handler(ctx: Context<SetPool>) -> Result<()> {
    let pool = read_pool(&ctx.accounts.pool_state.to_account_info())?;
    let (base, quote) = (ctx.accounts.base_mint.key(), ctx.accounts.quote_mint.key());
    require!(
        (pool.mint_0 == base && pool.mint_1 == quote) || (pool.mint_0 == quote && pool.mint_1 == base),
        VaultError::WrongPool
    );

    let s = &mut ctx.accounts.strategy;
    s.vault = ctx.accounts.vault.key();
    s.pool = ctx.accounts.pool_state.key();
    s.quote_mint = quote;
    s.quote_reserve = ctx.accounts.quote_reserve.key();
    s.locked = false;
    s.bump = ctx.bumps.strategy;
    Ok(())
}

/// Депозит и вывод: если стратегия создана и средства «в работе» — отказ.
pub fn ensure_unlocked(strategy: &AccountInfo) -> Result<()> {
    if strategy.data_is_empty() {
        return Ok(()); // стратегии ещё нет — все средства в base_reserve
    }
    let s = Strategy::try_deserialize(&mut &strategy.try_borrow_data()?[..])?;
    require!(!s.locked, VaultError::FundsDeployed);
    Ok(())
}
