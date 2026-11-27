//! Учёт долей. Всё считаем в u128, чтобы произведение двух u64 не переполнилось,
//! и округляем вниз — в пользу vault, а не пользователя.

use anchor_lang::prelude::*;

use crate::errors::VaultError;

/// Сколько share-токенов выдать за `amount` базового токена.
/// Первый вкладчик (supply == 0) получает 1:1; дальше — пропорционально:
/// amount × supply ÷ total_assets.
pub fn shares_for_deposit(amount: u64, total_assets: u64, share_supply: u64) -> Result<u64> {
    if share_supply == 0 || total_assets == 0 {
        return Ok(amount);
    }
    let shares = (amount as u128)
        .checked_mul(share_supply as u128)
        .ok_or(VaultError::MathOverflow)?
        / total_assets as u128;
    u64::try_from(shares).map_err(|_| VaultError::MathOverflow.into())
}

/// Сколько базового токена отдать за `shares`: shares × total_assets ÷ supply.
pub fn assets_for_shares(shares: u64, total_assets: u64, share_supply: u64) -> Result<u64> {
    require!(share_supply > 0, VaultError::MathOverflow);
    let assets = (shares as u128)
        .checked_mul(total_assets as u128)
        .ok_or(VaultError::MathOverflow)?
        / share_supply as u128;
    u64::try_from(assets).map_err(|_| VaultError::MathOverflow.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn first_deposit_is_one_to_one() {
        assert_eq!(shares_for_deposit(1_000, 0, 0).unwrap(), 1_000);
    }

    #[test]
    fn late_depositor_gets_fewer_shares() {
        // пример из методички: 1100 в vault, 1000 share, вносим 110 → 100 share
        assert_eq!(shares_for_deposit(110, 1_100, 1_000).unwrap(), 100);
    }

    #[test]
    fn rounding_goes_down() {
        assert_eq!(shares_for_deposit(1, 3, 2).unwrap(), 0);
        assert_eq!(assets_for_shares(1, 3, 2).unwrap(), 1);
    }

    #[test]
    fn withdraw_gets_share_of_profit() {
        // 1000 share из 1000, в vault 1100 → получаем 1100
        assert_eq!(assets_for_shares(1_000, 1_100, 1_000).unwrap(), 1_100);
    }

    #[test]
    fn no_overflow_on_large_values() {
        assert_eq!(shares_for_deposit(u64::MAX, u64::MAX, u64::MAX).unwrap(), u64::MAX);
    }
}
