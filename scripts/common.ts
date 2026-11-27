import * as anchor from "@anchor-lang/core";
import { Program } from "@anchor-lang/core";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { LiquidityVault } from "../target/types/liquidity_vault";
import idl from "../target/idl/liquidity_vault.json";

export const RPC = process.env.RPC_URL ?? "https://api.devnet.solana.com";
export const DEPLOYMENTS = path.join(__dirname, "..", "deployments", "devnet.json");

export function loadWallet(): Keypair {
  const file = process.env.WALLET ?? path.join(os.homedir(), ".config", "solana", "id.json");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8"))));
}

export function setup() {
  const connection = new Connection(RPC, "confirmed");
  const payer = loadWallet();
  const provider = new anchor.AnchorProvider(connection, new anchor.Wallet(payer), { commitment: "confirmed" });
  anchor.setProvider(provider);
  const program = new Program<LiquidityVault>(idl as LiquidityVault, provider);
  return { connection, payer, provider, program };
}

/** Публичные адреса devnet храним в deployments/devnet.json (никаких ключей). */
export function readDeployments(): Record<string, any> {
  return fs.existsSync(DEPLOYMENTS) ? JSON.parse(fs.readFileSync(DEPLOYMENTS, "utf8")) : {};
}

export function saveDeployments(patch: Record<string, any>) {
  const next = { ...readDeployments(), ...patch };
  fs.writeFileSync(DEPLOYMENTS, JSON.stringify(next, null, 2) + "\n");
  return next;
}

export const explorer = (kind: "address" | "tx", id: string | PublicKey) =>
  `https://explorer.solana.com/${kind}/${id.toString()}?cluster=devnet`;
