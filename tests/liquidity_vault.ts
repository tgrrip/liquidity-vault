import * as anchor from "@anchor-lang/core";
import { Program } from "@anchor-lang/core";
import { Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, createMint, getMint, getAccount } from "@solana/spl-token";
import { expect } from "chai";
import { LiquidityVault } from "../target/types/liquidity_vault";
import { vaultPdas, memberPda } from "./helpers";

describe("liquidity_vault", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.liquidityVault as Program<LiquidityVault>;
  const conn = provider.connection;
  const admin = (provider.wallet as anchor.Wallet).payer;

  const alice = Keypair.generate();
  let baseMint: PublicKey;
  let pdas: ReturnType<typeof vaultPdas>;

  before(async () => {
    const sig = await conn.requestAirdrop(alice.publicKey, 2 * LAMPORTS_PER_SOL);
    await conn.confirmTransaction(sig, "confirmed");
    baseMint = await createMint(conn, admin, admin.publicKey, null, 6);
    pdas = vaultPdas(program.programId, baseMint);
  });

  describe("неделя 8: каркас", () => {
    it("create_vault создаёт настройки, share-токен и хранилище", async () => {
      await program.methods
        .createVault()
        .accountsPartial({
          admin: admin.publicKey,
          baseMint,
          vault: pdas.vault,
          shareMint: pdas.shareMint,
          baseReserve: pdas.baseReserve,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .rpc();

      const vault = await program.account.vault.fetch(pdas.vault);
      expect(vault.admin.toBase58()).to.eq(admin.publicKey.toBase58());
      expect(vault.baseMint.toBase58()).to.eq(baseMint.toBase58());
      expect(vault.totalDeposited.toNumber()).to.eq(0);

      // share-токен выпускает только PDA vault, а не администратор
      const share = await getMint(conn, pdas.shareMint);
      expect(share.mintAuthority!.toBase58()).to.eq(pdas.vault.toBase58());
      expect(share.decimals).to.eq(6);
      expect(Number(share.supply)).to.eq(0);

      // хранилище принадлежит PDA vault
      const reserve = await getAccount(conn, pdas.baseReserve);
      expect(reserve.owner.toBase58()).to.eq(pdas.vault.toBase58());
      expect(reserve.mint.toBase58()).to.eq(baseMint.toBase58());
    });

    it("повторно создать vault для того же токена нельзя", async () => {
      let failed = false;
      try {
        await program.methods
          .createVault()
          .accountsPartial({ admin: admin.publicKey, baseMint, tokenProgram: TOKEN_PROGRAM_ID })
          .rpc();
      } catch {
        failed = true;
      }
      expect(failed).to.eq(true);
    });

    it("open_member создаёт карточку по адресу из кошелька", async () => {
      await program.methods
        .openMember()
        .accountsPartial({ user: alice.publicKey, vault: pdas.vault })
        .signers([alice])
        .rpc();

      const member = await program.account.member.fetch(memberPda(program.programId, pdas.vault, alice.publicKey));
      expect(member.owner.toBase58()).to.eq(alice.publicKey.toBase58());
      expect(member.vault.toBase58()).to.eq(pdas.vault.toBase58());
      expect(member.deposited.toNumber()).to.eq(0);

      const vault = await program.account.vault.fetch(pdas.vault);
      expect(vault.memberCount.toNumber()).to.eq(1);
    });
  });
});
