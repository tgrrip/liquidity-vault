# Liquidity Vault

DeFi-vault на Solana (Anchor 1.2.2, devnet): пользователи вносят токен VLT в общий «котёл» и получают
**share-токены** — квитанцию о своей доле. Администратор меняет часть средств через **Raydium CLMM** и
держит позицию в выбранном ценовом диапазоне. Комиссии пула увеличивают котёл, и каждый share
начинает стоить больше VLT. Забрать токены может только владелец share: все хранилища принадлежат
PDA программы, у которых нет приватного ключа.

| | |
|---|---|
| Сайт (devnet) | **https://tgrrip-liquidity-vault.vercel.app** |
| Программа | [`GqGcTQX5i4jFswehhzPpmTpZw8ajPPkqJv1V3XVQMRF1`](https://explorer.solana.com/address/GqGcTQX5i4jFswehhzPpmTpZw8ajPPkqJv1V3XVQMRF1?cluster=devnet) |
| Vault | [`5kZMpxudvNjrSeGjjC8CzFaYFujCNeVCNSiiZpwpVfEA`](https://explorer.solana.com/address/5kZMpxudvNjrSeGjjC8CzFaYFujCNeVCNSiiZpwpVfEA?cluster=devnet) |
| Пул Raydium CLMM USDV/VLT | [`9b6FYTttgVJaVFmtwBztX9BdCJ8oreBjEF7hGyiWYkzi`](https://explorer.solana.com/address/9b6FYTttgVJaVFmtwBztX9BdCJ8oreBjEF7hGyiWYkzi?cluster=devnet) |
| Все публичные адреса | [`deployments/devnet.json`](deployments/devnet.json) |
| Сценарий Demo Day | [`DEMO.md`](DEMO.md) |

## Содержание

- [Как это работает](#как-это-работает) · [Архитектура и аккаунты](#архитектура-и-аккаунты)
- [Запуск](#запуск) · [Безопасность](#безопасность) · [Использование ИИ](#использование-ии) · [Вклад](#вклад)
- По неделям: [8](#неделя-8--каркас-vault) · [9](#неделя-9--депозит-и-share-токены) · [10](#неделя-10--cpi-и-вывод-из-vault) · [11](#неделя-11--amm-и-концентрированная-ликвидность) · [12](#неделя-12--swap-через-raydium) · [13](#неделя-13--позиция-в-clmm-пуле) · [14](#неделя-14--веб-интерфейс-вариант-а) · [15 — Demo Day](DEMO.md)

## Как это работает

```
 пользователь                         vault (программа)                       Raydium CLMM
 ───────────                          ─────────────────                       ────────────
 claim_test_tokens ──100 VLT (1 раз)── faucet ["faucet", vault]
 deposit(VLT) ─────────────────────►  base_reserve   ── mint share ──► пользователю
                                       │  admin: swap(min_out) ─CPI swap_v2──► пул
                                       │  admin: open_position ─CPI──────────► позиция (NFT у PDA)
                                       │  admin: collect_fees  ◄─комиссии───── позиция
                                       │  admin: close_position ◄─ликвидность─ позиция
 withdraw(share) ◄─────────────────── base_reserve   ◄─ burn share
```

- **Цена share** = `VLT в хранилище ÷ выпущено share`. Депозит: `share = amount × supply ÷ assets`
  (первый вкладчик — 1:1). Вывод: `amount = share × assets ÷ supply`. Всё в `u128`, округление вниз —
  в пользу vault (`programs/liquidity_vault/src/math.rs`, юнит-тесты там же).
- Пока средства «в работе» (лежит второй токен или открыта позиция), `strategy.locked = true`:
  депозит и вывод закрыты, иначе доля посчиталась бы по неполной стоимости. Перед выводом админ
  закрывает позицию и меняет USDV обратно в VLT (упрощение учебной версии).

## Архитектура и аккаунты

| Аккаунт | Seeds | Что хранит | Кто распоряжается |
|---|---|---|---|
| `Vault` | `["vault", base_mint]` | админ, mint'ы, адреса хранилищ, учёт | программа; authority всех токенов vault |
| share mint | `["share_mint", vault]` | share-токен | выпускает только PDA `Vault` |
| `base_reserve` | `["reserve", vault, base_mint]` | внесённые VLT | PDA `Vault` |
| `quote_reserve` | `["reserve", vault, quote_mint]` | USDV после обмена | PDA `Vault` |
| `Member` | `["member", vault, user]` | сколько внёс пользователь | программа |
| `Strategy` | `["strategy", vault]` | пул, второй токен, флаг `locked` | программа |
| `VaultPosition` | `["position", vault]` | NFT позиции, тики, ликвидность, комиссии | программа |
| authority | `["authority", vault]` | без данных; владелец NFT позиции, платит ренту в Raydium | PDA (invoke_signed) |
| work-счета | `["work", vault, mint]` | временные счета authority при открытии позиции | PDA authority |
| faucet | `["faucet", vault]` | тестовые VLT для демо (не влияет на цену share) | PDA `Vault` |
| `FaucetClaim` | `["claim", vault, user]` | отметка «уже получал» | программа |

| Инструкция | Кто | Неделя |
|---|---|---|
| `create_vault`, `open_member` | админ / пользователь | 8 |
| `deposit` | пользователь | 9 |
| `withdraw` | пользователь | 10 |
| `set_pool`, `swap` | админ | 12 |
| `open_position`, `collect_fees`, `close_position` | админ | 13 |
| `init_faucet`, `claim_test_tokens`, `set_admin` | админ / любой кошелёк / админ | 14 |

Структура репозитория: `programs/liquidity_vault` — программа на Rust/Anchor; `tests/` — тесты
(localnet); `scripts/` — сценарии в devnet по неделям; `app/` — веб-интерфейс (Next.js);
`deployments/devnet.json` — адреса и транзакции.

## Запуск

Нужны Rust, Solana CLI, Anchor 1.2.2, Node.js 20+, yarn.

```bash
# программа и тесты
yarn install
anchor build
anchor test --validator legacy          # 15 тестов на локальном валидаторе
cargo test -p liquidity_vault --lib     # юнит-тесты расчёта долей

# веб-интерфейс
cd app && npm install && npm run dev    # http://localhost:3000, Phantom/Solflare в режиме devnet
```

Сценарии devnet (кошелёк — `~/.config/solana/id.json` или `WALLET=...`):

| Скрипт | Что делает |
|---|---|
| `scripts/deploy-program.ts` | деплой/апгрейд программы пачками транзакций (публичный RPC отвечает 408/429 на `solana program deploy`) |
| `scripts/01-create-vault.ts` … `06-position.ts` | недели 8–13 по порядку |
| `scripts/07-unwind.ts` | закрыть позицию и вернуть USDV в VLT (перед демо) |
| `scripts/08-faucet.ts` | создать и пополнить faucet тестовых VLT |
| `scripts/09-set-admin.ts <адрес>` | передать права админа (например, своему Phantom для страницы `/admin`) |

Ключи и seed-фразы в репозиторий не попадают (`.gitignore`: `*-keypair.json`, `id.json`, `keys/`, `.env`).

## Безопасность

| Риск | Что сделано |
|---|---|
| Админ забирает средства себе | хранилища и mint share принадлежат PDA; ни одна инструкция не переводит токены админу; выход `swap`/`collect_fees`/`close_position` — только в хранилища vault (`has_one`) — тест «администратор не может перевести токены…» |
| Чужая карточка / чужие share | seeds карточки включают подписанта; `token::authority = user` для счетов пользователя |
| Подмена аккаунтов пула | `read_pool` проверяет владельца (Raydium CLMM), mint'ы, хранилища, `amm_config`, observation — по данным самого `PoolState` |
| Slippage и sandwich | `min_amount_out` в `swap`, `min_base/min_quote` в `close_position`, `amount_*_max` в `open_position`; Raydium откатывает транзакцию |
| Переполнение и округление | `u128`, `checked_*`, округление вниз в пользу vault |
| Неверная цена share, пока средства в пуле | `locked` закрывает депозит и вывод (`FundsDeployed`) |
| Повторный faucet | PDA `FaucetClaim` создаётся через `init` — второй раз не создать |

Известные ограничения учебной версии:

- **Доверие к админу в стратегии.** Админ не может украсть средства, но может обменять их по плохой
  цене (задать маленький `min_amount_out`) или держать позицию в неудачном диапазоне. В продуктах это
  решают оракулом цены и лимитами.
- **Атака «первого вкладчика»** (донат в хранилище до первого депозита, чтобы следующие получили
  0 share) смягчена отказом при 0 share (`ZeroAmount`), но полностью — только «мёртвыми» share или
  минимальным первым депозитом.
- Стоимость позиции не входит в цену share автоматически — поэтому нужен `locked`.

## Использование ИИ

Проект сделан с помощью ИИ-ассистента **Claude** (Anthropic) в среде Claude Code — использование
ИИ-инструментов согласовано с преподавателем курса.

- **Что сделано с помощью ИИ:** код программы (`programs/`), тесты (`tests/`), devnet-скрипты
  (`scripts/`), веб-интерфейс (`app/`), этот README и `DEMO.md`, деплой и все транзакции в devnet.
  Коммиты недель 8–14 сделаны через ИИ без пометки в сообщении коммита; начиная с доработок
  после недели 14 коммиты помечены строкой `Co-Authored-By: Claude`.
- **Как проверялось:** 15 тестов на localnet и 5 юнит-тестов математики; каждый шаг недель 8–14
  выполнен в devnet, ссылки на транзакции — в разделах ниже; интерфейс — `lint`, `tsc`, `build`,
  проверка на ширине 375 и 1280; функции интерфейса прогнаны в devnet тестовым кошельком.
- Решения по проекту — см. [Вклад](#вклад).

## Вклад

**tgrrip** (владелец репозитория):

- выбрал(а) структуру сдачи (один репозиторий, коммит на неделю), деплой в devnet, вариант А
  недели 14, передачу прав админа через `set_admin`, деплой интерфейса на Vercel;
- создал(а) репозиторий, пополнил(а) devnet-кошелёк через faucet, согласовал(а) использование ИИ
  с преподавателем;
- _дополните: что проверяли сами (Phantom, транзакции в Explorer), что меняли, кто что показывает на Demo Day._

**ИИ-ассистент Claude:** реализация и документация — см. [Использование ИИ](#использование-ии).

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

---

## Неделя 13 — позиция в CLMM-пуле

Vault сам становится провайдером ликвидности. Все действия — только администратор
(`has_one = admin`), CPI в Raydium подписывают PDA.

| Инструкция | CPI в Raydium | Что делает |
|---|---|---|
| `open_position(tick_lower, tick_upper, …, liquidity, amount_base_max, amount_quote_max)` | `open_position_with_token22_nft` | кладёт оба токена в диапазон; `amount_*_max` — сколько vault максимум готов отдать |
| `collect_fees()` | `decrease_liquidity_v2(liquidity = 0)` | забирает накопленные комиссии прямо в хранилища vault |
| `close_position(min_base, min_quote)` | `decrease_liquidity_v2(всё)` + `close_position` | выводит всю ликвидность (не меньше минимумов), сжигает NFT |

### Новые аккаунты

```
Vault ─┬─ VaultPosition  PDA ["position", vault]   nft_mint, тики, liquidity, is_open, комиссии всего
       └─ authority      PDA ["authority", vault]  системный аккаунт без данных — владелец NFT позиции
             └─ work_base / work_quote  PDA ["work", vault, mint]  рабочие счета authority
```

**Зачем `authority`.** В Raydium `open_position` один и тот же `payer` и платит ренту новых аккаунтов
(NFT, `personal_position`, tick arrays — это system transfer), и подписывает перевод токенов в пул.
`Vault` — аккаунт с данными, источником system transfer он быть не может. Пустой PDA — может.
Поэтому при открытии vault переводит `amount_*_max` на рабочие счета authority, authority открывает
позицию и сразу возвращает остаток в хранилища. SOL на ренту authority получает от админа
(пополнение до 0.2 SOL внутри `open_position`). Комиссии и выведенная ликвидность идут прямо
в хранилища vault: получатель в `decrease_liquidity_v2` — любые токен-аккаунты.

Пока позиция открыта, `strategy.locked = true` — депозит и вывод закрыты (`FundsDeployed`).

> **Упрощение учебной версии.** Пока средства в позиции или во втором токене, пользователи не могут
> их вывести. Перед выводом администратор закрывает позицию и меняет второй токен обратно в первый.
> В настоящих продуктах стоимость позиции учитывается в цене share автоматически.

Транзакции `open_position` содержат ~30 аккаунтов, поэтому отправляются как v0 с адресной таблицей
[`Ca6D…Ljta`](https://explorer.solana.com/address/Ca6DSs75XJ4XmfdLxfbCAzqNLuv2yuiuxeACFLnZLjta?cluster=devnet).

### Devnet: открыть → обмены → собрать комиссии → закрыть

Скрипт `scripts/06-position.ts`. Перед стартом в vault 450 VLT + 198.965136 USDV (после недели 12),
цена 1.9893 USDV/VLT.

| Шаг | Результат | Транзакция |
|---|---|---|
| **open** ±8%: диапазон **1.8441 – 2.1683** USDV/VLT | в позицию **111.145386 VLT + 194.985834 USDV** | [3CnzAg…R4u8H](https://explorer.solana.com/tx/3CnzAgqKVxPvYnHaekdjggaPebpQWgBSkmpJV9Cn3qCq6CTa3NjJUM1rTLjpAubtNFmwfTgCVuHDMfmNvHAR4u8H?cluster=devnet) |
| 6 обменов с кошелька админа: 3 × (150 USDV → VLT, 75 VLT → USDV) | цена гуляет 1.9893 ↔ 1.9969, остаётся в диапазоне | [1](https://explorer.solana.com/tx/3C2RyVWmCyeMmJcnZM8mEJxkf6xARXauQPs5AYggwqCien4igYZpLrwUw8E5eB3wDBxUptNkBQkcvy9VjBtVjgpx?cluster=devnet) · [2](https://explorer.solana.com/tx/Q14UNqgFpMauQuTSELUE3yJTkS7EQURmCn87yt4afvREorm4r7on6udxKqpTGw9mnPTpiZmp2W9QHDFejBW4E3r?cluster=devnet) · [3](https://explorer.solana.com/tx/5HRnjuDaDXp4QjPCzkCxbmsydkrbZgSKdXT1JBJKdiKGSJWg1qJa9h8MwTWVbs51AWkSbHTCVcLMH3EsLKJu9ZLN?cluster=devnet) · [4](https://explorer.solana.com/tx/5BkJcq3tC9nfS74PBUHYDBsh2n6iwkaGmibei3REz6xMVuotBLbG5QnwZciMhPXu3KWi3orafEAzxS346CxiyiQV?cluster=devnet) · [5](https://explorer.solana.com/tx/3QpKbhBq6EqNpnMJgStdVjcyJxV2BiPzGgydYtwwMP75guLd7LGRRJDt9S838Fo1QB6aEtfZYkwit53CPpwn9Tg2?cluster=devnet) · [6](https://explorer.solana.com/tx/zMf4akVG4sEt9d7eDkvJ65ahh2dBbq1xL78y2ctRjVFeymbwMjAUZcP8apF9UXxq1aZoZUhKxtK88kcD2g7pbgH?cluster=devnet) |
| **collect_fees** | комиссий заработано: **+0.031252 VLT, +0.062505 USDV** | [2uuNnW…Rm4r](https://explorer.solana.com/tx/2uuNnWFdUQzhS9Gferqf8zH77AohCYwgHJEKtyNAeWywNSmV8DaRPzw2xWyqs3RJ7D26KtApJcNFNmDPpBGZm9Rr?cluster=devnet) |
| **close** (минимумы — 98% от расчётного) | вернулось **111.093781 VLT + 195.088489 USDV** | [271jmQ…7Yg](https://explorer.solana.com/tx/271jmQXNpAQPn5Z2Jhwr5FW55LwAV3dJ9EgnEp4WDeUygCuWtd6hajrVjrzB2jax9hfrxFTiniJqqmA5vWMzo7Yg?cluster=devnet) |

**Разбор цифр.**

- В позицию ушло не всё: при цене внутри диапазона нужны оба токена в определённой пропорции, а
  USDV у vault было всего 199. Лимитирующий токен — USDV, поэтому VLT ушло 111 из 450
  (остальные 339 VLT ждали в хранилище).
- Комиссии маленькие и это ожидаемо. Объём обменов — 450 USDV + 225 VLT, комиссия пула 0.25% →
  всего ≈ 1.125 USDV + 0.5625 VLT на всех провайдеров. Рядом с ценой стоит ручная позиция недели 11
  (2000 VLT + 3378 USDV), vault даёт ≈ 5.5% ликвидности и получил ≈ 5.5% комиссий.
- Вернулось 111.094 VLT + 195.088 USDV против положенных 111.145 + 194.986: цена при закрытии
  (1.9894) почти та же, что при открытии (1.9893), но обмены чуть сместили состав позиции к USDV.

### Ребалансировка

| Шаг | Результат | Транзакция |
|---|---|---|
| open ±4%: **1.9232 – 2.0792** | 127.606332 VLT + 195.147691 USDV | [5nRLu7…tGQHxWf](https://explorer.solana.com/tx/5nRLu7xucUkc1GUvCUJDTgdnYcnGHfpGV2jZFSbzULdoNzKhm4H8vpZp9G67qGM1MUqba37Se1gnhwfzttGQHxWf?cluster=devnet) |
| 2 крупные покупки VLT (по 1500 USDV) | цена **2.1390** — выше верхней границы | [1](https://explorer.solana.com/tx/38iNkGqHk5AoHoSvnLwTGALfKMDjMoVEGAZMsWM4ftW6rjx9MN3HnBEfcq2LMYVL5zhAX8RBjuaC4U7oZ9vvs4Qj?cluster=devnet) · [2](https://explorer.solana.com/tx/57wb1vmvhkYD1dxRcDdpHeSZyyH8XzkELPsnX3m1rcRZhieQr9235oGhTYexencKBVPURGiLJ9k4fskQP9rSk911?cluster=devnet) |
| close | вернулось **0 VLT + 455.215729 USDV** — позиция целиком превратилась в USDV | [5nGv7t…CineX](https://explorer.solana.com/tx/5nGv7tnmM7pw4G2Adp5YPRjKk6G4x2LE3eAr2HF5vuGjjWkCkTNx67X57kP1Y4jtedEdydvQJ688EyaN71vCineX?cluster=devnet) |
| open ±4% вокруг новой цены: **2.0667 – 2.2344** | 266.401289 VLT + 450.014368 USDV | [5Fs7Yt…uPpLu](https://explorer.solana.com/tx/5Fs7YtYTusDB8zcm5boKvxALQMRShkUnrEyRkRf1T2Z4YbxjFi9ekWeDqn4Y7FCLaS3uQnRDSAWgzTbZ6B3uPpLu?cluster=devnet) |

Комиссии, накопленные позицией 2 за время крупных обменов, пришли вместе с ликвидностью при
`close` — `decrease_liquidity_v2` забирает и то, и другое. Поэтому в `fees_*_total` их нет.

Сейчас открыта позиция 3 (NFT
[`3kkm…hySs`](https://explorer.solana.com/address/3kkmKZbN7ABtmuyryZDDk9iEhvMStmv5FkTGg74UhySs?cluster=devnet)),
в хранилищах 55.97 VLT + 9.18 USDV, `strategy.locked = true`.
`VaultPosition`: [`A5iA…ctA2`](https://explorer.solana.com/address/A5iAL8H6MHJSYHfX1ndCst4utFozwoB9iL7Fkkq8ctA2?cluster=devnet),
authority: [`8ncr…W31y`](https://explorer.solana.com/address/8ncrDN1qEWxUA4G1cNzRUEDevZu2oAPBkf6Qw6mKW31y?cluster=devnet).

**Цена ребалансировки.** До позиции 2 в vault было ≈ 450 VLT + 199 USDV. Если бы vault просто
держал токены, при цене 2.139 это стоило бы ≈ 1161.5 USDV. После выхода цены вверх позиция 2
продала свои VLT по пути, и сейчас у vault ≈ 322.4 VLT + 459.2 USDV ≈ 1148.8 USDV. Разница
(≈ 12.7 USDV) — непостоянные потери: плата за то, что ликвидность продаёт растущий токен.

### Проверьте себя

- **Почему соотношение токенов в позиции зависит от того, где цена внутри диапазона?** Ниже
  текущей цены позиция «стоит на покупку» (держит quote), выше — «на продажу» (держит base).
  Цена у нижней границы — почти всё в base, у верхней — почти всё в quote. Отсюда разные пропорции
  у позиций 1, 2 и 3.
- **Что будет, если цена уйдёт выше верхней границы?** Вся ликвидность продана в quote: позиция 2
  вернула 0 VLT + 455 USDV. Она перестаёт зарабатывать, пока цена не вернётся.
- **Зачем нужна ребалансировка и кто её делает?** Чтобы ликвидность снова стояла вокруг текущей цены
  и зарабатывала комиссии. Делает администратор: закрывает старую позицию и открывает новую
  (`opened_count = 3`). У пользователя для этого нет прав.

---

## Неделя 14 — веб-интерфейс (вариант А)

`app/` — Next.js 16 (App Router) + TypeScript + Tailwind, кошельки через Solana Wallet Adapter
(Phantom и Solflare подключаются через Wallet Standard). Сеть — devnet.

```bash
cd app
cp .env.example .env.local   # при желании: свой RPC и адрес сайта
npm install
npm run dev                  # http://localhost:3000
```

### Что умеет

**Главная `/` — пользователь**

- подключение Phantom / Solflare (devnet);
- состояние vault: сколько токенов в хранилище, сколько share выпущено, **цена share**, цена в пуле,
  статус «депозит и вывод открыты / средства в работе»;
- мой кошелёк: VLT, мои share и сколько они стоят сейчас в VLT, SOL на комиссии;
- **Открыть карточку** → **Внести** (показывает, сколько share получите) → **Вывести** (сколько VLT вернётся);
- статус каждой транзакции со ссылкой на Explorer; ошибки программы показываются текстом из IDL
  (например, «Средства vault в работе…»);
- кнопка «Получить 100 тестовых VLT» — инструкция программы `claim_test_tokens` (один раз на кошелёк, из хранилища faucet), без секретов на сервере.

**`/admin` — администратор**

- обмен через Raydium в обе стороны, минимум на выходе = ожидаемое −1% (расчёт тем же симулятором SDK);
- открыть позицию ±N% вокруг текущей цены на все средства vault;
- собрать комиссии, закрыть позицию;
- если подключён не админ — предупреждение: программа всё равно отклонит действие (`NotAdmin`).

Код: `app/src/lib/vault.ts` (чтение состояния, депозит/вывод), `app/src/lib/admin.ts` (Raydium),
`app/src/components/*`. Логика та же, что в `scripts/0*.ts`, только подписывает кошелёк в браузере.

### Проверка в devnet

- Перед демонстрацией vault возвращён в исходное состояние скриптом `scripts/07-unwind.ts`, который
  использует **тот же код, что и страница администратора** (`app/src/lib/admin.ts`):
  закрыть позицию 3 — [4tLinL…EnDU7](https://explorer.solana.com/tx/4tLinLZgm7UAu6mSDDPb4di2METmTAw1gMWtBu74mecCwzaXtRxfs1ayphLtx3EqnD9SRdDnms4oZV3KUAEenDU7?cluster=devnet),
  обменять 459.198 USDV → VLT — [4dFKhy…B52CpF](https://explorer.solana.com/tx/4dFKhyT6fu5dKCDSxP73wyfpavMH75FHHQkSd7c4FMdZ5kiN4D2fGhSeU5cyAtyYzaoLea7AscqqX7PubHY52CpF?cluster=devnet).
  Итог: в vault **535.25 VLT на 500 share — цена share 1.0705 VLT** (на старте недели 13 было
  1.1 → после вывода/ребалансировки и обратного обмена 1.0705; разница — непостоянные потери
  ребалансировки минус комиссии), `locked = false`.
- Функции депозита и вывода из `app/src/lib/vault.ts` прогнаны в devnet кошельком user2:
  внёс 50 VLT → 46.7075 share (50 ÷ 1.0705), вывел все share → 49.999999 VLT (округление вниз на
  одну минимальную единицу — в пользу vault).
- `npm run lint`, `npx tsc --noEmit`, `npm run build` — без ошибок; страницы проверены на ширине
  375 и 1280, светлая и тёмная тема, 404, нет горизонтального скролла.

### Адреса devnet

| | |
|---|---|
| Программа | [`GqGc…MRF1`](https://explorer.solana.com/address/GqGcTQX5i4jFswehhzPpmTpZw8ajPPkqJv1V3XVQMRF1?cluster=devnet) |
| Vault | [`5kZM…fEA`](https://explorer.solana.com/address/5kZMpxudvNjrSeGjjC8CzFaYFujCNeVCNSiiZpwpVfEA?cluster=devnet) |
| VLT / USDV | [`Ez3k…xtDc`](https://explorer.solana.com/address/Ez3kVtFG4ToLLxPQJm7QAN9D56wk4q7jayJUVCgnxtDc?cluster=devnet) / [`8bg9…vfbR`](https://explorer.solana.com/address/8bg9NPpUArA1Ht1mBiDJBDcrbMFPDjGgu7kSaCthvfbR?cluster=devnet) |
| Пул Raydium CLMM | [`9b6F…Ykzi`](https://explorer.solana.com/address/9b6FYTttgVJaVFmtwBztX9BdCJ8oreBjEF7hGyiWYkzi?cluster=devnet) |

Полная схема аккаунтов — в разделах недель 8, 12 и 13; все адреса — в `deployments/devnet.json`.

### Доработки: faucet в программе и передача прав админа

- **Faucet перенесён в программу.** Раньше для кнопки «Получить VLT» нужен был серверный роут с
  секретным ключом. Теперь это инструкция `claim_test_tokens`: 100 VLT из хранилища
  `["faucet", vault]` один раз на кошелёк (отметка — PDA `["claim", vault, user]`). Сайт работает
  без секретов, хранилище vault и цена share не затрагиваются.
- **`set_admin(new_admin)`** — текущий админ передаёт права другому кошельку (например, своему
  Phantom), чтобы показывать страницу `/admin` в браузере без копирования приватных ключей.
  Страница админа читает текущего админа из аккаунта `Vault`.
- Тесты: не-админ не может создать faucet, пустой faucet → `FaucetEmpty`, второй claim
  отклоняется, хранилище vault не меняется, `set_admin` только от админа — итого **15 тестов**.

| Devnet | Транзакция |
|---|---|
| апгрейд программы | [3PQtxM…6ywQKREv](https://explorer.solana.com/tx/3PQtxM2v4fynU7AtCkhfft4qkt23ViTGzHpjQBj5hWuJQg8zErJuEAuQovmGJX9X8aCNRKnMkLeCdyQv6ywQKREv?cluster=devnet) |
| `init_faucet` | [4vWtNR…ZqDMqCW](https://explorer.solana.com/tx/4vWtNRNBw6JeQmyrCrLeeAfM8jgsmnGLWD9yvGQR4fy262ZzmxbScJSg5XS8sD2rDMqCW7MhLTu9tzv7qQpoYDiz?cluster=devnet) |
| пополнение faucet на 100 000 VLT | [2YbRfF…h1E22Xg](https://explorer.solana.com/tx/2YbRfFFYGsZX9trCL2NoZVsiSnhRnU6CsDsUGcYXuUM3YbaZQ513dmgAkwcPLem1gCbMGbsmRT5xFjN2Bh1E22Xg?cluster=devnet) |
| `claim_test_tokens` (user2 получил 100 VLT) | [wfQwM6…owoNvXur](https://explorer.solana.com/tx/wfQwM6e1k9Y4G7gMJ6CgJer54E7DFjDD7pV6zKpTCWewDhNmKkomBUCwNQ2kwJLBRnWuCuUhcqVw4v5owoNvXur?cluster=devnet) |

Хранилище faucet: [`z535…uohpz`](https://explorer.solana.com/address/z535N6VmPgwxYbrTmCSTTu9ELsYdTng8HUWJCNuohpz?cluster=devnet).

### Деплой интерфейса

Сайт: **https://tgrrip-liquidity-vault.vercel.app** (Vercel, папка `app/`, переменная
`NEXT_PUBLIC_SITE_URL`). Секретов на сервере нет — всё, что меняет состояние, подписывает кошелёк
пользователя. Повторный деплой: `cd app && vercel deploy --prod`.

### Администратор для демо

Права админа переданы Phantom-кошельку `8SpWHaQVdMqucrPYG6gcVGya6GvMjPokpyZ28EdCmTNT` —
`set_admin`: [nvDna4…aZZs6](https://explorer.solana.com/tx/nvDna4kUdm6ZQSc6Yd5HPViE7ohpbC6eT41fChoWasCcU9Mysg6LqrT2zYxeSeaBmEEuvBd2DRWEwcm8hiaZZs6?cluster=devnet).
Админские действия (обмен, позиция, комиссии) теперь выполняются на странице `/admin` этим кошельком;
CLI-скрипты `05`–`07` работают, только если вернуть права CLI-кошельку
(`A8KgRCLXAqAEKrxjYr3mgforwTMXQrBKk7bEVZ8FLU6k`) через `/admin` → «Права администратора».

### Названия токенов в кошельке

Чтобы Phantom показывал **VLT**, **USDV** и **vSHARE** вместо «Неизвестный токен», у токенов есть
метаданные Metaplex Token Metadata (`scripts/11-token-metadata.ts`). VLT и USDV подписывает их
mint authority (CLI-кошелёк). У share-токена mint authority — PDA vault, поэтому метаданные создаёт
инструкция программы `init_share_metadata` (CPI `CreateMetadataAccountV3` с подписью PDA; имя,
символ и ссылка зашиты в код). JSON и иконки токенов — в `app/public/tokens/`.

| | Транзакция |
|---|---|
| VLT — Vault Token | [926Fhr…5tcVtLX](https://explorer.solana.com/tx/926Fhr9YW3LNefZyjqLVivFqoCoR56Sv51Hadd3ictzTANRDBAcr7t9pisxGrJMi9DSt8ED1ZV2nwyf55tcVtLX?cluster=devnet) |
| USDV — Vault USD | [3wfWNw…UpAiSHJ](https://explorer.solana.com/tx/3wfWNwVtFBfeDug3JaWJyXr9Fh5eWmpyLj4H24i5APn9cAiJN9X4wsicYoXKXjtpmz7hrUeAqr91d9Z9UVpAiSHJ?cluster=devnet) |
| vSHARE — Liquidity Vault Share (`init_share_metadata`) | [3JRFsA…1uwjG58b](https://explorer.solana.com/tx/3JRFsAgSSuPy8TwRvzmgLdjgWmhVJKiZy3i6PYS4M5tyRgNoERjufjsJqp8uLtWtAA7MSYmXbQjKE3AQ1uwjG58b?cluster=devnet) |
