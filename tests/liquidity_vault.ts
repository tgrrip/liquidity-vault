import * as anchor from "@anchor-lang/core";
import { Program } from "@anchor-lang/core";
import { Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createMint,
  getAccount,
  getAssociatedTokenAddressSync,
  getMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  transfer,
} from "@solana/spl-token";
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

  describe("неделя 9: депозит и share-токены", () => {
    const bob = Keypair.generate();
    let aliceBase: PublicKey;
    let bobBase: PublicKey;

    const deposit = (user: Keypair, userBase: PublicKey, amount: number) =>
      program.methods
        .deposit(new anchor.BN(amount))
        .accountsPartial({
          user: user.publicKey,
          vault: pdas.vault,
          member: memberPda(program.programId, pdas.vault, user.publicKey),
          baseMint,
          shareMint: pdas.shareMint,
          baseReserve: pdas.baseReserve,
          userBase,
          userShares: getAssociatedTokenAddressSync(pdas.shareMint, user.publicKey),
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user])
        .rpc();

    const sharesOf = async (user: PublicKey) =>
      Number((await getAccount(conn, getAssociatedTokenAddressSync(pdas.shareMint, user))).amount);

    before(async () => {
      const sig = await conn.requestAirdrop(bob.publicKey, 2 * LAMPORTS_PER_SOL);
      await conn.confirmTransaction(sig, "confirmed");
      aliceBase = (await getOrCreateAssociatedTokenAccount(conn, admin, baseMint, alice.publicKey)).address;
      bobBase = (await getOrCreateAssociatedTokenAccount(conn, admin, baseMint, bob.publicKey)).address;
      await mintTo(conn, admin, baseMint, aliceBase, admin, 10_000);
      await mintTo(conn, admin, baseMint, bobBase, admin, 10_000);
      await program.methods.openMember().accountsPartial({ user: bob.publicKey, vault: pdas.vault }).signers([bob]).rpc();
    });

    it("нулевой депозит запрещён", async () => {
      let msg = "";
      try {
        await deposit(alice, aliceBase, 0);
      } catch (e: any) {
        msg = String(e);
      }
      expect(msg).to.contain("ZeroAmount");
    });

    it("первый вкладчик получает share 1:1", async () => {
      await deposit(alice, aliceBase, 1_000);
      expect(await sharesOf(alice.publicKey)).to.eq(1_000);
      expect(Number((await getAccount(conn, pdas.baseReserve)).amount)).to.eq(1_000);
      const m = await program.account.member.fetch(memberPda(program.programId, pdas.vault, alice.publicKey));
      expect(m.deposited.toNumber()).to.eq(1_000);
    });

    it("после дохода поздний вкладчик получает меньше share: 110 → 100", async () => {
      // имитируем доход vault: +100 токенов в хранилище (как будто пришли комиссии пула)
      await mintTo(conn, admin, baseMint, pdas.baseReserve, admin, 100);
      await deposit(bob, bobBase, 110);
      expect(await sharesOf(bob.publicKey)).to.eq(100);

      const vault = await program.account.vault.fetch(pdas.vault);
      expect(vault.totalDeposited.toNumber()).to.eq(1_110);
      expect(Number((await getMint(conn, pdas.shareMint)).supply)).to.eq(1_100);
    });

    it("чужую карточку использовать нельзя", async () => {
      let failed = false;
      try {
        await program.methods
          .deposit(new anchor.BN(10))
          .accountsPartial({
            user: bob.publicKey,
            vault: pdas.vault,
            member: memberPda(program.programId, pdas.vault, alice.publicKey),
            baseMint,
            shareMint: pdas.shareMint,
            baseReserve: pdas.baseReserve,
            userBase: bobBase,
            userShares: getAssociatedTokenAddressSync(pdas.shareMint, bob.publicKey),
            tokenProgram: TOKEN_PROGRAM_ID,
          })
          .signers([bob])
          .rpc();
      } catch {
        failed = true;
      }
      expect(failed).to.eq(true);
    });

    describe("неделя 10: CPI и вывод", () => {
      const withdraw = (user: Keypair, userBase: PublicKey, shares: number) =>
        program.methods
          .withdraw(new anchor.BN(shares))
          .accountsPartial({
            user: user.publicKey,
            vault: pdas.vault,
            member: memberPda(program.programId, pdas.vault, user.publicKey),
            baseMint,
            shareMint: pdas.shareMint,
            baseReserve: pdas.baseReserve,
            userBase,
            userShares: getAssociatedTokenAddressSync(pdas.shareMint, user.publicKey),
            tokenProgram: TOKEN_PROGRAM_ID,
          })
          .signers([user])
          .rpc();

      const baseOf = async (acc: PublicKey) => Number((await getAccount(conn, acc)).amount);

      it("нельзя вернуть больше share, чем есть", async () => {
        let msg = "";
        try {
          await withdraw(bob, bobBase, 101);
        } catch (e: any) {
          msg = String(e);
        }
        expect(msg).to.contain("InsufficientShares");
      });

      it("администратор не может перевести токены из хранилища своей подписью", async () => {
        let failed = false;
        try {
          await transfer(conn, admin, pdas.baseReserve, aliceBase, admin, 100);
        } catch {
          failed = true;
        }
        expect(failed).to.eq(true);
      });

      it("bob возвращает 100 share и получает 110 (1210 × 100 ÷ 1100)", async () => {
        const before = await baseOf(bobBase);
        await withdraw(bob, bobBase, 100);
        expect((await baseOf(bobBase)) - before).to.eq(110);
        expect(await sharesOf(bob.publicKey)).to.eq(0);
        expect(Number((await getMint(conn, pdas.shareMint)).supply)).to.eq(1_000);
      });

      it("alice забирает 1000 share → 1100: её вклад плюс весь доход", async () => {
        const before = await baseOf(aliceBase);
        await withdraw(alice, aliceBase, 1_000);
        expect((await baseOf(aliceBase)) - before).to.eq(1_100);
        expect(await baseOf(pdas.baseReserve)).to.eq(0);
        const m = await program.account.member.fetch(memberPda(program.programId, pdas.vault, alice.publicKey));
        expect(m.deposited.toNumber()).to.eq(0);
      });
    });
  });

  describe("неделя 14: faucet и передача прав админа", () => {
    const carol = Keypair.generate();
    const faucet = () =>
      PublicKey.findProgramAddressSync([Buffer.from("faucet"), pdas.vault.toBuffer()], program.programId)[0];

    const claim = (user: Keypair) =>
      program.methods
        .claimTestTokens()
        .accountsPartial({
          user: user.publicKey,
          vault: pdas.vault,
          baseMint,
          faucetReserve: faucet(),
          userBase: getAssociatedTokenAddressSync(baseMint, user.publicKey),
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user])
        .rpc();

    before(async () => {
      const sig = await conn.requestAirdrop(carol.publicKey, 2 * LAMPORTS_PER_SOL);
      await conn.confirmTransaction(sig, "confirmed");
    });

    it("не-админ не может создать faucet", async () => {
      let msg = "";
      try {
        await program.methods
          .initFaucet()
          .accountsPartial({ admin: carol.publicKey, vault: pdas.vault, baseMint, faucetReserve: faucet(), tokenProgram: TOKEN_PROGRAM_ID })
          .signers([carol])
          .rpc();
      } catch (e: any) {
        msg = String(e);
      }
      expect(msg).to.contain("NotAdmin");
    });

    it("пустой faucet отвечает FaucetEmpty", async () => {
      await program.methods
        .initFaucet()
        .accountsPartial({ admin: admin.publicKey, vault: pdas.vault, baseMint, faucetReserve: faucet(), tokenProgram: TOKEN_PROGRAM_ID })
        .rpc();
      let msg = "";
      try {
        await claim(carol);
      } catch (e: any) {
        msg = String(e);
      }
      expect(msg).to.contain("FaucetEmpty");
    });

    it("кошелёк получает 100 токенов один раз; хранилище vault не меняется", async () => {
      await mintTo(conn, admin, baseMint, faucet(), admin, 1_000 * 10 ** 6);
      const reserveBefore = Number((await getAccount(conn, pdas.baseReserve)).amount);
      await claim(carol);
      const got = Number((await getAccount(conn, getAssociatedTokenAddressSync(baseMint, carol.publicKey))).amount);
      expect(got).to.eq(100 * 10 ** 6);
      expect(Number((await getAccount(conn, pdas.baseReserve)).amount)).to.eq(reserveBefore);

      let failed = false;
      try {
        await claim(carol);
      } catch {
        failed = true;
      }
      expect(failed).to.eq(true);
    });

    it("set_admin: только админ, новый админ получает права, старый их теряет", async () => {
      const setAdmin = (signer: Keypair, to: PublicKey) =>
        program.methods.setAdmin(to).accountsPartial({ admin: signer.publicKey, vault: pdas.vault }).signers([signer]).rpc();

      let msg = "";
      try {
        await setAdmin(carol, carol.publicKey);
      } catch (e: any) {
        msg = String(e);
      }
      expect(msg).to.contain("NotAdmin");

      await setAdmin(admin, carol.publicKey);
      expect((await program.account.vault.fetch(pdas.vault)).admin.toBase58()).to.eq(carol.publicKey.toBase58());

      msg = "";
      try {
        await setAdmin(admin, admin.publicKey);
      } catch (e: any) {
        msg = String(e);
      }
      expect(msg).to.contain("NotAdmin");

      await setAdmin(carol, admin.publicKey); // вернуть как было
      expect((await program.account.vault.fetch(pdas.vault)).admin.toBase58()).to.eq(admin.publicKey.toBase58());
    });
  });
});
