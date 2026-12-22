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
    #[msg("Аккаунт не принадлежит пулу Raydium из стратегии")]
    WrongPool,
    #[msg("Пул отдал меньше заданного минимума (slippage)")]
    SlippageExceeded,
    #[msg("Средства vault в работе (второй токен или позиция): депозит и вывод временно закрыты")]
    FundsDeployed,
    #[msg("Позиция уже открыта — сначала закройте её")]
    PositionAlreadyOpen,
    #[msg("Позиция не открыта")]
    PositionNotOpen,
    #[msg("Некорректный адрес нового администратора")]
    InvalidAdmin,
    #[msg("В faucet закончились тестовые токены")]
    FaucetEmpty,
}
