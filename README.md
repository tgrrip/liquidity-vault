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

---

## Неделя 11 — AMM и концентрированная ликвидность

Скрипт `scripts/04-create-pool.ts` на официальном Raydium SDK v2 (по образцу `raydium-sdk-V2-demo/src/clmm`,
подключение к devnet — `scripts/raydium.ts`):

1. Второй тестовый токен **USDV** (6 знаков) и баланс обоих токенов на кошельке.
2. CLMM-пул **USDV / VLT**: конфиг devnet `CD4a…Q1qu` — комиссия **0.25%**, `tickSpacing = 60`,
   начальная цена **1 VLT = 2 USDV**.
3. Ручная позиция со своего кошелька в диапазоне вокруг текущей цены.

| | Адрес |
|---|---|
| VLT (базовый токен vault, mintB пула) | [`Ez3kVtFG4ToLLxPQJm7QAN9D56wk4q7jayJUVCgnxtDc`](https://explorer.solana.com/address/Ez3kVtFG4ToLLxPQJm7QAN9D56wk4q7jayJUVCgnxtDc?cluster=devnet) |
| USDV (второй токен, mintA пула) | [`8bg9NPpUArA1Ht1mBiDJBDcrbMFPDjGgu7kSaCthvfbR`](https://explorer.solana.com/address/8bg9NPpUArA1Ht1mBiDJBDcrbMFPDjGgu7kSaCthvfbR?cluster=devnet) |
| CLMM-пул | [`9b6FYTttgVJaVFmtwBztX9BdCJ8oreBjEF7hGyiWYkzi`](https://explorer.solana.com/address/9b6FYTttgVJaVFmtwBztX9BdCJ8oreBjEF7hGyiWYkzi?cluster=devnet) |
| Программа Raydium CLMM (devnet) | [`DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH`](https://explorer.solana.com/address/DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH?cluster=devnet) |
| NFT ручной позиции (Token-2022) | [`83cD6P7XXob6qXdHmSuRSUp2q8S78azLx6c33j8qziqv`](https://explorer.solana.com/address/83cD6P7XXob6qXdHmSuRSUp2q8S78azLx6c33j8qziqv?cluster=devnet) |
| Создание пула | [51cZtM…zzYWf](https://explorer.solana.com/tx/51cZtMLoMSsTc1R8pQMEULMcj2mH6YbMABjSsSK9gptJYDt67Pq4dC2DixaJX9QW6pTd6wWXU1cwu1bSKGwzzYWf?cluster=devnet) |
| Открытие позиции | [3Kvsrz…nLyp](https://explorer.solana.com/tx/3KvsrzuHRhPnLJ7bAygRAR7Rgs2aLdkbXewuennfH6K1DLe2CFQqxkYRi8dNk6Fhc265yK5nDjoAvbpUmnErnLyp?cluster=devnet) |

Хранилища пула, observation и tick-array bitmap записаны в `deployments/devnet.json → pool` —
они нужны для CPI на неделях 12–13.

### Цена и диапазон

- Mint'ы в пуле упорядочены по адресу: **mintA = USDV, mintB = VLT**, поэтому Raydium хранит цену как
  «VLT за 1 USDV» = **0.5**. В привычных единицах — **2 USDV за 1 VLT**.
- Диапазон позиции: тики **−8040 … −6000** → **1.822 … 2.234 USDV за VLT** (≈ −9% … +12%).
  Хотели ±10%, но границы должны быть кратны `tickSpacing = 60`, поэтому они округлились до ближайших
  допустимых тиков — отсюда асимметрия.
- В позицию легло **2000 VLT + 3378.15 USDV**. Соотношение не 1 : 2, потому что текущая цена стоит
  в диапазоне не по центру: чем ближе цена к одной границе, тем больше в позиции того токена,
  который при движении к ней «продаётся».

**Почему такой диапазон.** Это тестовая пара без внешнего рынка, цену двигают только наши обмены на
неделях 12–13. ±10% достаточно узко, чтобы ликвидность была плотной (обмены почти не сдвигают цену
и позиция зарабатывает), и достаточно широко, чтобы несколько тестовых обменов не вывели цену за
границы. Плюс при `tickSpacing = 60` одна tick array покрывает 3600 тиков (≈ ±40% цены): весь
диапазон лежит в двух соседних массивах (`-10800` и `-7200`), и для обмена хватает одного-двух массивов.

### Проверьте себя

- **Чем CLMM отличается от простого пула?** В `x·y=k` ликвидность размазана по всем ценам от 0 до ∞.
  В CLMM провайдер выбирает диапазон, и вся его ликвидность работает только там — на ту же сумму
  она глубже и получает больше комиссий.
- **Что будет, когда цена выйдет из диапазона?** Позиция целиком превратится в один токен (тот,
  который дешевеет), перестанет участвовать в обменах и зарабатывать, пока цена не вернётся или
  диапазон не переставят.
- **Почему узкий диапазон зарабатывает больше, но требует внимания?** Та же сумма на меньшем
  интервале цен = больше ликвидности на тик = больше доля в каждой комиссии. Но цена чаще выходит
  за узкие границы, и позицию приходится ребалансировать.

---

## Неделя 12 — swap через Raydium

Raydium вызывается без внешнего крейта: инструкция `swap_v2` собирается вручную по исходникам
`raydium-io/raydium-clmm` (`programs/liquidity_vault/src/raydium.rs`: program id devnet,
дискриминатор `sha256("global:swap_v2")[..8]`, порядок аккаунтов как в `SwapSingleV2`) и
отправляется через `invoke_signed` — подписывает PDA vault.

Новое в программе:

- **`Strategy`** — PDA `["strategy", vault]`: пул, второй токен (`quote_mint`), его хранилище
  `["reserve", vault, quote_mint]` (владелец — PDA vault) и флаг `locked`. Отдельный аккаунт, чтобы
  не мигрировать уже созданный `Vault`.
- **`set_pool`** (админ) — проверяет, что пул принадлежит Raydium CLMM и содержит именно наши
  два токена, создаёт `Strategy` и хранилище USDV.
- **`swap(amount_in, min_amount_out, base_to_quote)`** (только админ) — сверяет `amm_config`,
  хранилища пула и observation с данными самого `PoolState`, вызывает `swap_v2` и ещё раз проверяет,
  что получено не меньше `min_amount_out`. Tick arrays (и bitmap extension) передаются в
  `remaining_accounts` — их подбирает клиент тем же симулятором, что и SDK (`swapInternal`).
- **Блокировка депозита и вывода.** Пока часть средств во втором токене, `locked = true`, и
  `deposit`/`withdraw` отвечают `FundsDeployed`: баланс `base_reserve` перестаёт отражать стоимость
  vault, доля посчиталась бы неверно. Упрощение учебной версии — см. неделю 13.

### Devnet

| | |
|---|---|
| `set_pool` | [4UhrfL…TrVj](https://explorer.solana.com/tx/4UhrfLQqny7t5gSFfhVVwrcvHh6EZibPwGpFRG6SZt9G9itjWMEgPgo93STa9tewmktBmJzksdkUP3PoricYTrVj?cluster=devnet) |
| ✅ Успешный обмен 100 VLT → **198.965136 USDV** (минимум 196.975484 = ожидаемое − 1%) | [3qbm58…D7hrX](https://explorer.solana.com/tx/3qbm58TEL8UDdPNedVNYxgA974r5uUQGoSrQntWeGTsX6PszGNpQyTCsCAmQ2yqaf2MsdLhQSYsCsRVGHB9D7hrX?cluster=devnet) |
| ❌ Отклонён из-за slippage: ожидалось 197.90 USDV, минимум задан 207.80 (+5%) → Raydium `TooLittleOutputReceived` (6018), откатилась вся транзакция | [2LTir4…3B9FYre](https://explorer.solana.com/tx/2LTir49YnwiL6nHxqBCxXAcEWDXaZDYGU9wxP4ShbvzGjJjcW3P1GEPD4q6GzKePmMHEHd7BRyYRGEi4T3B9FYre?cluster=devnet) |

Отклонённый обмен отправлен с `skipPreflight`, поэтому он есть в сети как упавшая транзакция: видно,
что ошибка возникла внутри CPI в Raydium и откатила и наш вызов.

### Как изменилась цена пула

| | USDV за 1 VLT |
|---|---|
| до обмена | 2.000000 |
| после продажи 100 VLT | **1.989290** (−0.54%) |

Vault продал VLT в пул — VLT в пуле стало больше, USDV меньше, и VLT подешевел. Ожидаемая сумма
для второго обмена уже меньше (197.90 против 198.97) — тот же размер сделки по новой, худшей цене.
Сдвиг небольшой, потому что вокруг текущей цены лежит ликвидность ручной позиции недели 11.

После обмена в vault 450 VLT + 198.965136 USDV, `strategy.locked = true`.

### Проверьте себя

- **Что такое slippage и как от него защищаются?** Разница между ожидаемой ценой и ценой исполнения
  (пока транзакция летит, другие меняют цену). Задают минимум на выходе: здесь `min_amount_out` =
  ожидаемое − 1%; если пул отдаёт меньше, Raydium отменяет обмен.
- **Почему цена сдвигается сильнее, если около текущей цены мало ликвидности?** Обмен «проходит» по
  тикам, пока не наберёт сумму. Чем меньше ликвидности на тик, тем больше тиков нужно пройти —
  и тем дальше уходит цена.
- **Почему обмен подписывает программа, а не администратор?** Токены лежат в хранилищах с
  authority = PDA vault. Админ только запускает инструкцию, а `payer` в `swap_v2` — сам vault
  (`invoke_signed`). Отправить результат обмена себе админ не может: выходной аккаунт — хранилище vault.
