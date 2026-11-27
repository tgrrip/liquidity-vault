use anchor_lang::prelude::*;

#[error_code]
pub enum VaultError {
    #[msg("Сумма должна быть больше нуля")]
    ZeroAmount,
    #[msg("Действие доступно только администратору vault")]
    NotAdmin,
    #[msg("Арифметическое переполнение")]
    MathOverflow,
    #[msg("Недостаточно share-токенов")]
    InsufficientShares,
}
