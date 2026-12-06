//! Olivine: pay-on-delivery escrow.
//!
//! A buyer locks tokens against a commitment `sha256(K)` chosen by the agent.
//! The agent can take the tokens only by calling `claim(K)`, which publishes `K`
//! in the transaction. The buyer then decrypts the delivered ciphertext with `K`.
//! If the agent does nothing before the deadline, the buyer calls `refund`.
//!
//! Scope: the program guarantees that payment and key reveal happen together.
//! It does not judge whether the decrypted result is any good.

use anchor_lang::prelude::*;
use anchor_spl::token_interface::{
    self, CloseAccount, Mint, TokenAccount, TokenInterface, TransferChecked,
};

declare_id!("5dSrXRsdgPuEd1VZgPtyrFFGrNcpMSujdGmwnTxe4CDh");

/// Shortest time a buyer must wait for a refund, and the agent has to claim.
pub const MIN_TIMEOUT_SECS: i64 = 30;
/// Longest an escrow can stay open.
pub const MAX_TIMEOUT_SECS: i64 = 7 * 24 * 60 * 60;
/// Per-escrow cap in raw token units while the program is unaudited
/// (50 units of a 6-decimal stablecoin).
pub const MAX_AMOUNT: u64 = 50_000_000;

#[program]
pub mod olivine {
    use super::*;

    /// Lock `amount` tokens for `agent` against `commitment = sha256(K)`.
    pub fn create(
        ctx: Context<Create>,
        order_id: [u8; 32],
        amount: u64,
        deadline: i64,
        commitment: [u8; 32],
    ) -> Result<()> {
        require!(amount > 0, OlivineError::ZeroAmount);
        require!(amount <= MAX_AMOUNT, OlivineError::AmountTooLarge);

        let now = Clock::get()?.unix_timestamp;
        require!(
            deadline >= now.saturating_add(MIN_TIMEOUT_SECS),
            OlivineError::DeadlineTooSoon
        );
        require!(
            deadline <= now.saturating_add(MAX_TIMEOUT_SECS),
            OlivineError::DeadlineTooFar
        );

        let escrow = &mut ctx.accounts.escrow;
        escrow.buyer = ctx.accounts.buyer.key();
        escrow.agent = ctx.accounts.agent.key();
        escrow.mint = ctx.accounts.mint.key();
        escrow.amount = amount;
        escrow.created_at = now;
        escrow.deadline = deadline;
        escrow.commitment = commitment;
        escrow.order_id = order_id;
        escrow.bump = ctx.bumps.escrow;

        token_interface::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.buyer_token.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.buyer.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;

        emit!(Created {
            escrow: ctx.accounts.escrow.key(),
            buyer: ctx.accounts.buyer.key(),
            agent: ctx.accounts.agent.key(),
            mint: ctx.accounts.mint.key(),
            order_id,
            amount,
            deadline,
            commitment,
        });
        Ok(())
    }

    /// Agent reveals `key`, takes the tokens, and the escrow closes.
    pub fn claim(ctx: Context<Claim>, key: [u8; 32]) -> Result<()> {
        let escrow = &ctx.accounts.escrow;
        let now = Clock::get()?.unix_timestamp;
        require!(now <= escrow.deadline, OlivineError::DeadlinePassed);
        require!(
            solana_sha256_hasher::hash(&key).to_bytes() == escrow.commitment,
            OlivineError::WrongKey
        );

        let amount = escrow.amount;
        let order_id = escrow.order_id;
        let buyer = escrow.buyer;
        let bump = [escrow.bump];
        let escrow_key = escrow.key();
        let seeds: &[&[u8]] = &[b"escrow", buyer.as_ref(), order_id.as_ref(), &bump];

        payout_and_close_vault(
            &ctx.accounts.token_program,
            &ctx.accounts.vault,
            &ctx.accounts.agent_token,
            &ctx.accounts.mint,
            &ctx.accounts.escrow.to_account_info(),
            &ctx.accounts.buyer.to_account_info(),
            amount,
            seeds,
        )?;

        emit!(Claimed {
            escrow: escrow_key,
            agent: ctx.accounts.agent.key(),
            order_id,
            key,
            amount,
        });
        Ok(())
    }

    /// Buyer takes the tokens back once the deadline has passed.
    pub fn refund(ctx: Context<Refund>) -> Result<()> {
        let escrow = &ctx.accounts.escrow;
        let now = Clock::get()?.unix_timestamp;
        require!(now > escrow.deadline, OlivineError::DeadlineNotReached);

        let amount = escrow.amount;
        let order_id = escrow.order_id;
        let buyer = escrow.buyer;
        let bump = [escrow.bump];
        let escrow_key = escrow.key();
        let seeds: &[&[u8]] = &[b"escrow", buyer.as_ref(), order_id.as_ref(), &bump];

        payout_and_close_vault(
            &ctx.accounts.token_program,
            &ctx.accounts.vault,
            &ctx.accounts.buyer_token,
            &ctx.accounts.mint,
            &ctx.accounts.escrow.to_account_info(),
            &ctx.accounts.buyer.to_account_info(),
            amount,
            seeds,
        )?;

        emit!(Refunded {
            escrow: escrow_key,
            buyer,
            order_id,
            amount,
        });
        Ok(())
    }
}

/// Moves everything in the vault to `destination`, then closes the vault and
/// sends its rent to `rent_to`. The escrow PDA signs both.
#[allow(clippy::too_many_arguments)]
fn payout_and_close_vault<'info>(
    token_program: &Interface<'info, TokenInterface>,
    vault: &InterfaceAccount<'info, TokenAccount>,
    destination: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    escrow: &AccountInfo<'info>,
    rent_to: &AccountInfo<'info>,
    amount: u64,
    seeds: &[&[u8]],
) -> Result<()> {
    let signer = &[seeds];

    token_interface::transfer_checked(
        CpiContext::new_with_signer(
            token_program.key(),
            TransferChecked {
                from: vault.to_account_info(),
                mint: mint.to_account_info(),
                to: destination.to_account_info(),
                authority: escrow.clone(),
            },
            signer,
        ),
        amount,
        mint.decimals,
    )?;

    token_interface::close_account(CpiContext::new_with_signer(
        token_program.key(),
        CloseAccount {
            account: vault.to_account_info(),
            destination: rent_to.clone(),
            authority: escrow.clone(),
        },
        signer,
    ))
}

#[derive(Accounts)]
#[instruction(order_id: [u8; 32])]
pub struct Create<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,

    /// CHECK: only its address is stored; the agent signs later in `claim`.
    pub agent: UncheckedAccount<'info>,

    pub mint: InterfaceAccount<'info, Mint>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = buyer,
        token::token_program = token_program,
    )]
    pub buyer_token: InterfaceAccount<'info, TokenAccount>,

    #[account(
        init,
        payer = buyer,
        space = 8 + Escrow::INIT_SPACE,
        seeds = [b"escrow", buyer.key().as_ref(), order_id.as_ref()],
        bump,
    )]
    pub escrow: Account<'info, Escrow>,

    #[account(
        init,
        payer = buyer,
        seeds = [b"vault", escrow.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = escrow,
        token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    pub agent: Signer<'info>,

    /// CHECK: receives the rent back; pinned to the buyer stored in the escrow.
    #[account(mut, address = escrow.buyer)]
    pub buyer: UncheckedAccount<'info>,

    pub mint: InterfaceAccount<'info, Mint>,

    #[account(
        mut,
        close = buyer,
        has_one = agent,
        has_one = mint,
        seeds = [b"escrow", escrow.buyer.as_ref(), escrow.order_id.as_ref()],
        bump = escrow.bump,
    )]
    pub escrow: Account<'info, Escrow>,

    #[account(
        mut,
        seeds = [b"vault", escrow.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = escrow,
        token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = agent,
        token::token_program = token_program,
    )]
    pub agent_token: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct Refund<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,

    pub mint: InterfaceAccount<'info, Mint>,

    #[account(
        mut,
        close = buyer,
        has_one = buyer,
        has_one = mint,
        seeds = [b"escrow", escrow.buyer.as_ref(), escrow.order_id.as_ref()],
        bump = escrow.bump,
    )]
    pub escrow: Account<'info, Escrow>,

    #[account(
        mut,
        seeds = [b"vault", escrow.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = escrow,
        token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = buyer,
        token::token_program = token_program,
    )]
    pub buyer_token: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
}

#[account]
#[derive(InitSpace)]
pub struct Escrow {
    pub buyer: Pubkey,
    pub agent: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub created_at: i64,
    pub deadline: i64,
    pub commitment: [u8; 32],
    pub order_id: [u8; 32],
    pub bump: u8,
}

#[event]
pub struct Created {
    pub escrow: Pubkey,
    pub buyer: Pubkey,
    pub agent: Pubkey,
    pub mint: Pubkey,
    pub order_id: [u8; 32],
    pub amount: u64,
    pub deadline: i64,
    pub commitment: [u8; 32],
}

#[event]
pub struct Claimed {
    pub escrow: Pubkey,
    pub agent: Pubkey,
    pub order_id: [u8; 32],
    pub key: [u8; 32],
    pub amount: u64,
}

#[event]
pub struct Refunded {
    pub escrow: Pubkey,
    pub buyer: Pubkey,
    pub order_id: [u8; 32],
    pub amount: u64,
}

#[error_code]
pub enum OlivineError {
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Amount is above the per-escrow cap")]
    AmountTooLarge,
    #[msg("Deadline must be at least 30 seconds away")]
    DeadlineTooSoon,
    #[msg("Deadline must be within 7 days")]
    DeadlineTooFar,
    #[msg("The deadline has passed; only a refund is possible")]
    DeadlinePassed,
    #[msg("The deadline has not passed yet")]
    DeadlineNotReached,
    #[msg("Key does not match the commitment")]
    WrongKey,
}
