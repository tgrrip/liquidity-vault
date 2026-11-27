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

---

## Неделя 9 — депозит и share-токены

Инструкция `deposit(amount)` делает три шага:

1. **Считает долю** до перевода (`math.rs`, всё в `u128`, округление вниз — в пользу vault):
   - первый вкладчик (`supply == 0`): `shares = amount`;
   - дальше: `shares = amount × share_supply ÷ total_assets`, где `total_assets` — баланс хранилища.
2. **Переводит токены** `user_base → base_reserve` (`transfer_checked`) — подписывает пользователь.
3. **Выпускает share** `mint_to → user_shares` — подписывает программа seeds `["vault", base_mint, bump]`.

Затем обновляет `Vault.total_deposited` и `Member.deposited`. `amount == 0` и депозит, который даёт
0 share, отклоняются (`ZeroAmount`). Чужую карточку подставить нельзя: seeds карточки включают
адрес подписанта.

### Devnet: сценарий из методички

| Шаг | В vault | Share выпущено | Транзакция |
|---|---|---|---|
| admin вносит 1000 | 1000 | 1000 | [2QY93w…ToQ1PR](https://explorer.solana.com/tx/2QY93wvPMqGvVLV5xpspwZKajikfcchxDriME29C6uGR54PQZguCuo23kkhDPoLuajyNGQpSRLYUE3wL1vToQ1PR?cluster=devnet) |
| vault «заработал» +100 | 1100 | 1000 | [3VtHcy…nbikZ](https://explorer.solana.com/tx/3VtHcynz4LsPCai3aV6ZX6kRTMGMAarQt9cNNKdMN4hZT78oDsd58NH56baFVskrtoXEc4Ko6Cteri1CoW1nbikZ?cluster=devnet) |
| user2 вносит 110 → **100 share** | 1210 | 1100 | [5tsUc1…xLJJL](https://explorer.solana.com/tx/5tsUc1DzPjZ6Fidupf58E7Cyem8MCYvda2ppUcav9y7Y5pbiw84ZtYukpYrDZHVGdzt9CbVAgLjinbzCBxrfLJJL?cluster=devnet) |

Доход здесь имитирован прямым выпуском базового токена в хранилище; с недели 13 его приносят
комиссии CLMM-позиции.

### Проверьте себя

- **Почему поздний вкладчик получает share меньше, чем внёс?** Share стоит `total_assets ÷ supply`.
  После дохода 1100 ÷ 1000 = 1.1 токена за share, поэтому 110 токенов = 100 share. Иначе новичок
  забрал бы часть дохода, заработанного до него.
- **Почему перевод подписывает пользователь, а выпуск — программа?** Двигаются токены пользователя —
  нужна его подпись. Mint authority share-токена — PDA vault, и подписать за неё может только программа.
- **Какие программы участвуют в транзакции депозита?** `liquidity_vault` → (CPI) Associated Token
  Program (создание ATA share при первом депозите) и Token Program (`TransferChecked`, `MintTo`).

---

## Неделя 10 — CPI и вывод из vault

`withdraw(shares)`:

1. `amount = shares × total_assets ÷ share_supply` (округление вниз, `math.rs`).
2. **CPI `burn`** share-токенов пользователя — подписывает **пользователь**: его подпись из внешней
   транзакции «передаётся» в Token Program.
3. **CPI `transfer_checked`** из хранилища пользователю — подписывает **программа** за PDA vault
   (`invoke_signed` с seeds `["vault", base_mint, bump]`).
4. `Vault.total_deposited` и `Member.deposited` уменьшаются (не ниже нуля: при доходе выводят больше,
   чем внесли).

Проверки: `shares > 0`, у пользователя хватает share (`InsufficientShares`), карточка и ATA —
именно его.

### Devnet

| Шаг | Получено | В vault / share после | Транзакция |
|---|---|---|---|
| user2 возвращает 100 share | **110** (100 × 1210 ÷ 1100) | 1100 / 1000 | [2Y4KcY…AJD4S](https://explorer.solana.com/tx/2Y4KcYAY8X5mpak6abWUoembvg3baUrnr6n22LwyFisQ2gzBEWxgS5hBPjLGmm36RGwomSWUWnrWqr4AQVLAJD4S?cluster=devnet) |
| admin возвращает 500 share | 550 | 550 / 500 | [2sC2ui…R61UV](https://explorer.solana.com/tx/2sC2ui8czs6edd8JHtQ82xTisAbUyhQswPf9eZ9Du48uzxoMfpUcpDSrc7rT3EP8aRCSr7Edo3snfKPuUCKR61UV?cluster=devnet) |

Цена share после каждого вывода остаётся 1.1 — вывод не задевает долю оставшихся.

### Какие CPI видны в транзакции вывода

В Explorer у транзакции user2 → *Instruction #1 (liquidity_vault: withdraw)* → **inner instructions**:

| # | Программа | Инструкция | Кто подписал |
|---|---|---|---|
| 1.1 | Token Program | `burn` 100 share с ATA user2 | user2 (подпись внешней транзакции) |
| 1.2 | Token Program | `transferChecked` 110 токенов `7vWX…9wM` (хранилище) → ATA user2 | PDA vault `5kZM…fEA` — `invoke_signed` |

Подписи PDA в списке подписантов транзакции нет: у неё нет ключа, Token Program принимает её как
подписанта только потому, что вызов пришёл из программы-владельца с правильными seeds.

### Проверьте себя

- **Что такое CPI и зачем он нужен?** Вызов одной программы из другой. Vault не двигает токены
  сам, он просит Token Program — и так же на неделях 12–13 попросит Raydium.
- **Когда подписывает пользователь, а когда программа?** Свои токены (сжигание share) — пользователь.
  Токены vault (хранилище, mint authority) — программа за PDA.
- **Почему админ не может забрать токены своей подписью?** Authority хранилища — PDA vault, а не
  админ. Token Program отклонит перевод (тест «администратор не может перевести токены…»).
  В программе нет инструкции, которая отдала бы токены кому-то, кроме владельца share.
