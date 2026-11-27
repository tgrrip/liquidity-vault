use anchor_lang::prelude::*;

pub const VAULT_SEED: &[u8] = b"vault";
pub const SHARE_MINT_SEED: &[u8] = b"share_mint";
pub const RESERVE_SEED: &[u8] = b"reserve";
pub const MEMBER_SEED: &[u8] = b"member";
pub const STRATEGY_SEED: &[u8] = b"strategy";

/// Стратегия vault (неделя 12+). PDA: ["strategy", vault].
/// Отдельный аккаунт, чтобы не мигрировать уже созданный Vault.
#[account]
#[derive(InitSpace)]
pub struct Strategy {
    pub vault: Pubkey,
    /// CLMM-пул Raydium, с которым работает vault.
    pub pool: Pubkey,
    /// Второй токен пула.
    pub quote_mint: Pubkey,
    /// Хранилище второго токена (владелец — PDA vault), seeds ["reserve", vault, quote_mint].
    pub quote_reserve: Pubkey,
    /// true, пока часть средств не в базовом токене (лежит quote или открыта позиция).
    /// Тогда депозит и вывод закрыты: баланс base_reserve не отражает всю стоимость vault,
    /// и доля посчиталась бы неверно (упрощение учебной версии, см. README недели 13).
    pub locked: bool,
    pub bump: u8,
}

/// Настройки vault. PDA: ["vault", base_mint].
/// Этот же адрес — authority share-токена и хранилища: подписать за него может только программа.
#[account]
#[derive(InitSpace)]
pub struct Vault {
    /// Кто управляет средствами (обмен, позиция в пуле). Забрать токены себе он не может.
    pub admin: Pubkey,
    /// Токен, который принимает vault.
    pub base_mint: Pubkey,
    /// Share-токен — квитанция о доле. Выпускает только программа.
    pub share_mint: Pubkey,
    /// Хранилище базового токена (token account, владелец — PDA vault).
    pub base_reserve: Pubkey,
    /// Сколько базового токена внесено за всё время (минус выведенное).
    pub total_deposited: u64,
    /// Сколько карточек открыто.
    pub member_count: u64,
    pub bump: u8,
    pub share_mint_bump: u8,
    pub base_reserve_bump: u8,
}

/// Карточка пользователя. PDA: ["member", vault, owner] —
/// адрес вычисляется из кошелька, список пользователей хранить не нужно.
#[account]
#[derive(InitSpace)]
pub struct Member {
    pub vault: Pubkey,
    pub owner: Pubkey,
    /// Сколько базового токена пользователь внёс (за вычетом выведенного).
    pub deposited: u64,
    pub bump: u8,
}
