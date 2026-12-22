use anchor_lang::prelude::*;

use crate::errors::VaultError;
use crate::state::*;

/// Передать права администратора другому кошельку (например, из CLI в Phantom).
/// Новый админ получает только управление стратегией; забрать средства он, как и старый, не может.
#[derive(Accounts)]
pub struct SetAdmin<'info> {
    pub admin: Signer<'info>,

    #[account(mut, has_one = admin @ VaultError::NotAdmin)]
    pub vault: Account<'info, Vault>,
}

pub fn set_admin_handler(ctx: Context<SetAdmin>, new_admin: Pubkey) -> Result<()> {
    require_keys_neq!(new_admin, Pubkey::default(), VaultError::InvalidAdmin);
    let vault = &mut ctx.accounts.vault;
    let old_admin = vault.admin;
    vault.admin = new_admin;
    emit!(AdminChanged { old_admin, new_admin });
    Ok(())
}

#[event]
pub struct AdminChanged {
    pub old_admin: Pubkey,
    pub new_admin: Pubkey,
}
