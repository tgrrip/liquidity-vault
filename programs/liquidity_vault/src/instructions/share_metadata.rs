//! Метаданные share-токена (Metaplex Token Metadata), чтобы кошельки показывали
//! «Liquidity Vault Share / vSHARE», а не «Неизвестный токен».
//! Mint authority share-токена — PDA vault, поэтому создать метаданные может только программа.
//! Имя, символ и ссылка зашиты в код; вызвать может кто угодно, второй раз Metaplex не даст.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::instruction::{AccountMeta, Instruction};
use anchor_lang::solana_program::program::invoke_signed;
use anchor_spl::token_interface::Mint;

use crate::state::*;

pub const TOKEN_METADATA_PROGRAM_ID: Pubkey = pubkey!("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const SHARE_NAME: &str = "Liquidity Vault Share";
const SHARE_SYMBOL: &str = "vSHARE";
const SHARE_URI: &str = "https://tgrrip-liquidity-vault.vercel.app/tokens/vshare.json";
/// Номер инструкции CreateMetadataAccountV3 в программе Metaplex.
const IX_CREATE_METADATA_V3: u8 = 33;

#[derive(Accounts)]
pub struct InitShareMetadata<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,

    #[account(has_one = share_mint)]
    pub vault: Account<'info, Vault>,

    pub share_mint: InterfaceAccount<'info, Mint>,

    /// CHECK: PDA Metaplex ["metadata", program, mint]; создаёт Metaplex.
    #[account(
        mut,
        seeds = [b"metadata", TOKEN_METADATA_PROGRAM_ID.as_ref(), share_mint.key().as_ref()],
        bump,
        seeds::program = TOKEN_METADATA_PROGRAM_ID,
    )]
    pub metadata: UncheckedAccount<'info>,

    /// CHECK: программа Metaplex Token Metadata.
    #[account(address = TOKEN_METADATA_PROGRAM_ID)]
    pub token_metadata_program: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}

fn borsh_string(out: &mut Vec<u8>, s: &str) {
    out.extend_from_slice(&(s.len() as u32).to_le_bytes());
    out.extend_from_slice(s.as_bytes());
}

pub fn init_share_metadata_handler(ctx: Context<InitShareMetadata>) -> Result<()> {
    // CreateMetadataAccountArgsV3 { data: DataV2, is_mutable, collection_details }
    let mut data = vec![IX_CREATE_METADATA_V3];
    borsh_string(&mut data, SHARE_NAME);
    borsh_string(&mut data, SHARE_SYMBOL);
    borsh_string(&mut data, SHARE_URI);
    data.extend_from_slice(&0u16.to_le_bytes()); // seller_fee_basis_points
    data.push(0); // creators: None
    data.push(0); // collection: None
    data.push(0); // uses: None
    data.push(1); // is_mutable
    data.push(0); // collection_details: None

    let a = &ctx.accounts;
    let vault_info = a.vault.to_account_info();
    let ix = Instruction {
        program_id: TOKEN_METADATA_PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(a.metadata.key(), false),
            AccountMeta::new_readonly(a.share_mint.key(), false),
            AccountMeta::new_readonly(vault_info.key(), true), // mint authority — PDA vault
            AccountMeta::new(a.payer.key(), true),
            AccountMeta::new_readonly(vault_info.key(), true), // update authority — PDA vault
            AccountMeta::new_readonly(a.system_program.key(), false),
            AccountMeta::new_readonly(a.rent.key(), false),
        ],
        data,
    };
    let base_mint = a.vault.base_mint;
    let seeds: &[&[u8]] = &[VAULT_SEED, base_mint.as_ref(), &[a.vault.bump]];
    invoke_signed(
        &ix,
        &[
            a.metadata.to_account_info(),
            a.share_mint.to_account_info(),
            vault_info.clone(),
            a.payer.to_account_info(),
            vault_info,
            a.system_program.to_account_info(),
            a.rent.to_account_info(),
            a.token_metadata_program.to_account_info(),
        ],
        &[seeds],
    )?;
    Ok(())
}
