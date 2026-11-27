use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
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
}
