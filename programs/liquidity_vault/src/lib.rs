use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod math;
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
}
