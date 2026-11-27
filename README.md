# Liquidity Vault

Учебный vault на Solana (Anchor 1.2.2, devnet). Пользователи вносят токен в общий «котёл» и получают
share-токены — квитанцию о своей доле. Администратор размещает средства в CLMM-пуле Raydium,
комиссии увеличивают котёл, и каждый share-токен начинает стоить дороже.

| | |
|---|---|
| Программа (devnet) | [`GqGcTQX5i4jFswehhzPpmTpZw8ajPPkqJv1V3XVQMRF1`](https://explorer.solana.com/address/GqGcTQX5i4jFswehhzPpmTpZw8ajPPkqJv1V3XVQMRF1?cluster=devnet) |
| Сеть | devnet (тесты — localnet) |
| Все публичные адреса | [`deployments/devnet.json`](deployments/devnet.json) |

## Запуск

```bash
yarn install
anchor build
anchor test --validator legacy          # тесты на локальном валидаторе
npx ts-node scripts/deploy-program.ts   # деплой/апгрейд в devnet
npx ts-node scripts/01-create-vault.ts  # неделя 8: vault + карточка
```

Кошелёк берётся из `~/.config/solana/id.json` (или `WALLET=...`). Ключи и seed-фразы в репозиторий
не попадают (`.gitignore`: `*-keypair.json`, `id.json`, `keys/`, `.env`).

`scripts/deploy-program.ts` — свой деплой через BPF Upgradeable Loader: публичный devnet RPC
отвечает 408/429 на `solana program deploy`, поэтому буфер пишется пачками по 8 транзакций с одним
blockhash и повторами.

---

## Неделя 8 — каркас vault

### Схема аккаунтов

```
                    admin (кошелёк, подписывает create_vault)
                      │ платит ренту, записан в Vault.admin
                      ▼
 base_mint ──► Vault  PDA ["vault", base_mint]            владелец: программа
               │  admin, base_mint, share_mint, base_reserve,
               │  total_deposited, member_count, bump'ы
               │
               ├─► share_mint   PDA ["share_mint", vault]  владелец: Token Program
               │                mint authority = Vault (PDA)
               │
               ├─► base_reserve PDA ["reserve", vault, base_mint]  владелец: Token Program
               │                token authority = Vault (PDA)
               │
               └─► Member       PDA ["member", vault, user] владелец: программа
                                vault, owner, deposited, bump
```

| Аккаунт | Что хранит | Кто владеет / распоряжается |
|---|---|---|
| `Vault` | настройки: админ, какой токен принимаем, адреса share-токена и хранилища, сколько внесено | программа (PDA) |
| `share_mint` | share-токен, decimals = как у базового | Token Program; выпускать может только PDA `Vault` |
| `base_reserve` | внесённые токены | Token Program; переводить может только PDA `Vault` |
| `Member` | сколько внёс конкретный пользователь | программа (PDA из адреса пользователя) |

Инструкции: `create_vault` (один раз на базовый токен) и `open_member` (пользователь заводит карточку).

### Devnet

| | |
|---|---|
| Базовый токен | [`Ez3kVtFG4ToLLxPQJm7QAN9D56wk4q7jayJUVCgnxtDc`](https://explorer.solana.com/address/Ez3kVtFG4ToLLxPQJm7QAN9D56wk4q7jayJUVCgnxtDc?cluster=devnet) |
| Vault | [`5kZMpxudvNjrSeGjjC8CzFaYFujCNeVCNSiiZpwpVfEA`](https://explorer.solana.com/address/5kZMpxudvNjrSeGjjC8CzFaYFujCNeVCNSiiZpwpVfEA?cluster=devnet) |
| Share-токен | [`Hmn9EURwypQbfq2omndCtm1FmtmX3zpxJcUiPa3Ged99`](https://explorer.solana.com/address/Hmn9EURwypQbfq2omndCtm1FmtmX3zpxJcUiPa3Ged99?cluster=devnet) |
| Хранилище | [`7vWXmrsw89u5J53z4uUtfCErp6jY5iDmJswGaYugJ9wM`](https://explorer.solana.com/address/7vWXmrsw89u5J53z4uUtfCErp6jY5iDmJswGaYugJ9wM?cluster=devnet) |
| Карточка админа | [`6qhzTvCDL75CjMdzuofLdRU3mfx4jJrsXjUxjmaLRtp3`](https://explorer.solana.com/address/6qhzTvCDL75CjMdzuofLdRU3mfx4jJrsXjUxjmaLRtp3?cluster=devnet) |
| `create_vault` | [5RTVTy…qexBf](https://explorer.solana.com/tx/5RTVTyMihsNCfAYL9SiKswcRF35PQHDoPUCehuXrFAUwd8fpDkQF4UNgEg4uvMyhM4iGJKAbB56t2vdxAV2qexBf?cluster=devnet) |
| `open_member` | [3rmayn…P3ko](https://explorer.solana.com/tx/3rmaynWr6RxWZZeSccNzLtrQf76Qfhmig7rn5ZizuhQf3hV5EX6QP49XrjDSnRV5W6iasEfqsCSxGGTPxdY9P3ko?cluster=devnet) |

### Проверьте себя

- **Почему share-токен выпускает программа, а не администратор?** Mint authority — PDA `Vault`.
  Иначе админ мог бы напечатать себе share-токенов и забрать чужую долю при выводе.
- **Что такое PDA и почему у неё нет приватного ключа?** Адрес, выведенный из seeds и program id так,
  чтобы он лежал вне кривой ed25519, — ключа к нему не существует. «Подписать» за него может только
  программа через `invoke_signed` с теми же seeds.
- **Как найти карточку пользователя?** Посчитать PDA `["member", vault, user]` — см.
  `memberPda()` в `tests/helpers.ts`. Список пользователей хранить не нужно.
