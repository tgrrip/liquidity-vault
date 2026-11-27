//! Вызовы Raydium CLMM без внешнего крейта: собираем инструкцию сами по исходникам
//! raydium-io/raydium-clmm (programs/amm/src/instructions/*.rs) и вызываем через invoke_signed.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::instruction::{AccountMeta, Instruction};

use crate::errors::VaultError;

/// Raydium CLMM в devnet (в mainnet — CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK).
pub const CLMM_PROGRAM_ID: Pubkey = pubkey!("DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH");
pub const MEMO_PROGRAM_ID: Pubkey = pubkey!("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

/// Первые 8 байт sha256("global:<имя>") — дискриминаторы инструкций Anchor.
pub const IX_SWAP_V2: [u8; 8] = [43, 4, 237, 11, 26, 201, 30, 98];
pub const IX_OPEN_POSITION_T22: [u8; 8] = [77, 255, 174, 82, 125, 29, 201, 46];
pub const IX_DECREASE_LIQUIDITY_V2: [u8; 8] = [58, 127, 188, 62, 79, 82, 196, 96];
pub const IX_CLOSE_POSITION: [u8; 8] = [123, 134, 81, 0, 49, 68, 98, 98];

/// Нужные поля PoolState (zero-copy, packed): смещения от начала аккаунта, с дискриминатором.
pub struct PoolView {
    pub amm_config: Pubkey,
    pub mint_0: Pubkey,
    pub mint_1: Pubkey,
    pub vault_0: Pubkey,
    pub vault_1: Pubkey,
    pub observation: Pubkey,
    pub tick_current: i32,
    pub sqrt_price_x64: u128,
}

fn read_pubkey(d: &[u8], off: usize) -> Pubkey {
    Pubkey::new_from_array(d[off..off + 32].try_into().unwrap())
}

pub fn read_pool(pool: &AccountInfo) -> Result<PoolView> {
    require_keys_eq!(*pool.owner, CLMM_PROGRAM_ID, VaultError::WrongPool);
    let d = pool.try_borrow_data()?;
    require!(d.len() >= 273, VaultError::WrongPool);
    // 8 дискриминатор | 1 bump | 32 amm_config | 32 owner | 32 mint0 | 32 mint1 | 32 vault0 | 32 vault1
    // | 32 observation | 1+1 decimals | 2 tick_spacing | 16 liquidity | 16 sqrt_price | 4 tick_current
    Ok(PoolView {
        amm_config: read_pubkey(&d, 9),
        mint_0: read_pubkey(&d, 73),
        mint_1: read_pubkey(&d, 105),
        vault_0: read_pubkey(&d, 137),
        vault_1: read_pubkey(&d, 169),
        observation: read_pubkey(&d, 201),
        sqrt_price_x64: u128::from_le_bytes(d[253..269].try_into().unwrap()),
        tick_current: i32::from_le_bytes(d[269..273].try_into().unwrap()),
    })
}

pub fn meta(info: &AccountInfo, writable: bool) -> AccountMeta {
    if writable {
        AccountMeta::new(*info.key, false)
    } else {
        AccountMeta::new_readonly(*info.key, false)
    }
}

/// Подписант-PDA: в CPI помечаем его signer, подпись даёт invoke_signed.
pub fn signer_meta(info: &AccountInfo, writable: bool) -> AccountMeta {
    if writable {
        AccountMeta::new(*info.key, true)
    } else {
        AccountMeta::new_readonly(*info.key, true)
    }
}

pub fn ix(data: Vec<u8>, metas: Vec<AccountMeta>) -> Instruction {
    Instruction { program_id: CLMM_PROGRAM_ID, accounts: metas, data }
}
