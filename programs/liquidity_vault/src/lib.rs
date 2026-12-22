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

    /// Неделя 13. Открыть позицию vault в CLMM-пуле в диапазоне [tick_lower, tick_upper].
    /// amount_*_max — сколько токенов vault максимум готов отдать в позицию.
    #[allow(clippy::too_many_arguments)]
    pub fn open_position<'info>(
        ctx: Context<'info, OpenPosition<'info>>,
        tick_lower: i32,
        tick_upper: i32,
        tick_array_lower_start: i32,
        tick_array_upper_start: i32,
        liquidity: u128,
        amount_base_max: u64,
        amount_quote_max: u64,
    ) -> Result<()> {
        open_position_handler(
            ctx,
            tick_lower,
            tick_upper,
            tick_array_lower_start,
            tick_array_upper_start,
            liquidity,
            amount_base_max,
            amount_quote_max,
        )
    }

    /// Неделя 13. Забрать накопленные комиссии позиции в хранилища vault.
    pub fn collect_fees<'info>(ctx: Context<'info, ManagePosition<'info>>) -> Result<()> {
        collect_fees_handler(ctx)
    }

    /// Неделя 13. Вывести всю ликвидность (не меньше минимумов) и закрыть позицию.
    pub fn close_position<'info>(
        ctx: Context<'info, ManagePosition<'info>>,
        min_base: u64,
        min_quote: u64,
    ) -> Result<()> {
        close_position_handler(ctx, min_base, min_quote)
    }

    /// Передать права администратора vault другому кошельку.
    pub fn set_admin(ctx: Context<SetAdmin>, new_admin: Pubkey) -> Result<()> {
        set_admin_handler(ctx, new_admin)
    }

    /// Создать хранилище faucet тестового токена (админ).
    pub fn init_faucet(ctx: Context<InitFaucet>) -> Result<()> {
        init_faucet_handler(ctx)
    }

    /// Получить тестовые токены из faucet — один раз на кошелёк.
    pub fn claim_test_tokens(ctx: Context<ClaimTestTokens>) -> Result<()> {
        claim_test_tokens_handler(ctx)
    }

    /// Метаданные share-токена (Metaplex), чтобы кошельки показывали его название.
    pub fn init_share_metadata(ctx: Context<InitShareMetadata>) -> Result<()> {
        init_share_metadata_handler(ctx)
    }
}
