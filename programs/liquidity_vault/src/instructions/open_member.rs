use anchor_lang::prelude::*;

use crate::state::*;

#[derive(Accounts)]
pub struct OpenMember<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(mut)]
    pub vault: Account<'info, Vault>,

    #[account(
        init,
        payer = user,
        space = 8 + Member::INIT_SPACE,
        seeds = [MEMBER_SEED, vault.key().as_ref(), user.key().as_ref()],
        bump,
    )]
    pub member: Account<'info, Member>,

    pub system_program: Program<'info, System>,
}

pub fn open_member_handler(ctx: Context<OpenMember>) -> Result<()> {
    let member = &mut ctx.accounts.member;
    member.vault = ctx.accounts.vault.key();
    member.owner = ctx.accounts.user.key();
    member.deposited = 0;
    member.bump = ctx.bumps.member;

    let vault = &mut ctx.accounts.vault;
    vault.member_count = vault.member_count.checked_add(1).unwrap();
    Ok(())
}
