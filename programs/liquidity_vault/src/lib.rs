use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod math;
pub mod raydium;
pub mod state;

use instructions::*;

declare_id!("GqGcTQX5i4jFswehhzPpmTpZw8ajPPkqJv1V3XVQMRF1");

#[program]
pub mod liquidity_vault {
    use super::*;

    /// Неделя 8. Создать vault: настройки, share-токен и хранилище базового токена.
    pub fn create_vault(ctx: Context<CreateVault>) -> Result<()> {
        create_vault_handler(ctx)
    }

    /// Неделя 8. Пользователь заводит свою «карточку» в vault.
    pub fn open_member(ctx: Context<OpenMember>) -> Result<()> {
        open_member_handler(ctx)
    }

    /// Неделя 9. Внести базовый токен и получить share-токены пропорционально доле.
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        deposit_handler(ctx, amount)
    }

    /// Неделя 10. Вернуть share-токены и забрать свою долю (CPI: burn + transfer от имени PDA).
    pub fn withdraw(ctx: Context<Withdraw>, shares: u64) -> Result<()> {
        withdraw_handler(ctx, shares)
    }

    /// Неделя 12. Привязать vault к CLMM-пулу Raydium и создать хранилище второго токена.
    pub fn set_pool(ctx: Context<SetPool>) -> Result<()> {
        set_pool_handler(ctx)
    }

    /// Неделя 12. Обмен через пул Raydium (CPI swap_v2), только администратор.
    /// min_amount_out — защита от slippage: если пул отдаст меньше, обмен отменяется.
    pub fn swap<'info>(
        ctx: Context<'info, Swap<'info>>,
        amount_in: u64,
        min_amount_out: u64,
        base_to_quote: bool,
    ) -> Result<()> {
        swap_handler(ctx, amount_in, min_amount_out, base_to_quote)
    }
}
