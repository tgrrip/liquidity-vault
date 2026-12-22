/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/liquidity_vault.json`.
 */
export type LiquidityVault = {
  "address": "GqGcTQX5i4jFswehhzPpmTpZw8ajPPkqJv1V3XVQMRF1",
  "metadata": {
    "name": "liquidityVault",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Liquidity Vault: учебный vault на Solana с share-токенами и позицией в Raydium CLMM"
  },
  "instructions": [
    {
      "name": "claimTestTokens",
      "docs": [
        "Получить тестовые токены из faucet — один раз на кошелёк."
      ],
      "discriminator": [
        214,
        44,
        182,
        173,
        157,
        35,
        25,
        172
      ],
      "accounts": [
        {
          "name": "user",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault"
        },
        {
          "name": "baseMint",
          "relations": [
            "vault"
          ]
        },
        {
          "name": "faucetReserve",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  102,
                  97,
                  117,
                  99,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "claim",
          "docs": [
            "Отметка «уже получал»: второй claim упадёт на init — аккаунт уже существует."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  108,
                  97,
                  105,
                  109
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              },
              {
                "kind": "account",
                "path": "user"
              }
            ]
          }
        },
        {
          "name": "userBase",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "user"
              },
              {
                "kind": "account",
                "path": "tokenProgram"
              },
              {
                "kind": "account",
                "path": "baseMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "closePosition",
      "docs": [
        "Неделя 13. Вывести всю ликвидность (не меньше минимумов) и закрыть позицию."
      ],
      "discriminator": [
        123,
        134,
        81,
        0,
        49,
        68,
        98,
        98
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "vault",
          "relations": [
            "strategy",
            "position"
          ]
        },
        {
          "name": "strategy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  116,
                  114,
                  97,
                  116,
                  101,
                  103,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "authority",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  117,
                  116,
                  104,
                  111,
                  114,
                  105,
                  116,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "baseMint",
          "relations": [
            "vault"
          ]
        },
        {
          "name": "quoteMint",
          "relations": [
            "strategy"
          ]
        },
        {
          "name": "baseReserve",
          "writable": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "quoteReserve",
          "writable": true,
          "relations": [
            "strategy"
          ]
        },
        {
          "name": "clmmProgram",
          "address": "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"
        },
        {
          "name": "poolState",
          "writable": true
        },
        {
          "name": "protocolPosition"
        },
        {
          "name": "tickArrayLower",
          "writable": true
        },
        {
          "name": "tickArrayUpper",
          "writable": true
        },
        {
          "name": "personalPosition",
          "writable": true
        },
        {
          "name": "positionNftMint",
          "writable": true
        },
        {
          "name": "positionNftAccount",
          "writable": true
        },
        {
          "name": "poolVaultBase",
          "writable": true
        },
        {
          "name": "poolVaultQuote",
          "writable": true
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "tokenProgram2022",
          "address": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
        },
        {
          "name": "memoProgram",
          "address": "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "minBase",
          "type": "u64"
        },
        {
          "name": "minQuote",
          "type": "u64"
        }
      ]
    },
    {
      "name": "collectFees",
      "docs": [
        "Неделя 13. Забрать накопленные комиссии позиции в хранилища vault."
      ],
      "discriminator": [
        164,
        152,
        207,
        99,
        30,
        186,
        19,
        182
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "vault",
          "relations": [
            "strategy",
            "position"
          ]
        },
        {
          "name": "strategy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  116,
                  114,
                  97,
                  116,
                  101,
                  103,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "authority",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  117,
                  116,
                  104,
                  111,
                  114,
                  105,
                  116,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "baseMint",
          "relations": [
            "vault"
          ]
        },
        {
          "name": "quoteMint",
          "relations": [
            "strategy"
          ]
        },
        {
          "name": "baseReserve",
          "writable": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "quoteReserve",
          "writable": true,
          "relations": [
            "strategy"
          ]
        },
        {
          "name": "clmmProgram",
          "address": "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"
        },
        {
          "name": "poolState",
          "writable": true
        },
        {
          "name": "protocolPosition"
        },
        {
          "name": "tickArrayLower",
          "writable": true
        },
        {
          "name": "tickArrayUpper",
          "writable": true
        },
        {
          "name": "personalPosition",
          "writable": true
        },
        {
          "name": "positionNftMint",
          "writable": true
        },
        {
          "name": "positionNftAccount",
          "writable": true
        },
        {
          "name": "poolVaultBase",
          "writable": true
        },
        {
          "name": "poolVaultQuote",
          "writable": true
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "tokenProgram2022",
          "address": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
        },
        {
          "name": "memoProgram",
          "address": "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "createVault",
      "docs": [
        "Неделя 8. Создать vault: настройки, share-токен и хранилище базового токена."
      ],
      "discriminator": [
        29,
        237,
        247,
        208,
        193,
        82,
        54,
        135
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "baseMint",
          "docs": [
            "Токен, который vault будет принимать."
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "baseMint"
              }
            ]
          }
        },
        {
          "name": "shareMint",
          "docs": [
            "Share-токен: те же decimals, что у базового; mint authority — PDA vault."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  97,
                  114,
                  101,
                  95,
                  109,
                  105,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "baseReserve",
          "docs": [
            "Хранилище базового токена; владелец — PDA vault."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  114,
                  101,
                  115,
                  101,
                  114,
                  118,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              },
              {
                "kind": "account",
                "path": "baseMint"
              }
            ]
          }
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "deposit",
      "docs": [
        "Неделя 9. Внести базовый токен и получить share-токены пропорционально доле."
      ],
      "discriminator": [
        242,
        35,
        198,
        137,
        82,
        225,
        242,
        182
      ],
      "accounts": [
        {
          "name": "user",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "member"
          ]
        },
        {
          "name": "member",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  109,
                  98,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              },
              {
                "kind": "account",
                "path": "user"
              }
            ]
          }
        },
        {
          "name": "strategy",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  116,
                  114,
                  97,
                  116,
                  101,
                  103,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "baseMint",
          "relations": [
            "vault"
          ]
        },
        {
          "name": "shareMint",
          "writable": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "baseReserve",
          "writable": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "userBase",
          "docs": [
            "Откуда списываем базовый токен — кошелёк пользователя."
          ],
          "writable": true
        },
        {
          "name": "userShares",
          "docs": [
            "Куда выпускаем share-токены; создаётся, если его ещё нет."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "user"
              },
              {
                "kind": "account",
                "path": "tokenProgram"
              },
              {
                "kind": "account",
                "path": "shareMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "initFaucet",
      "docs": [
        "Создать хранилище faucet тестового токена (админ)."
      ],
      "discriminator": [
        122,
        64,
        137,
        151,
        7,
        139,
        100,
        57
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "vault"
        },
        {
          "name": "baseMint",
          "relations": [
            "vault"
          ]
        },
        {
          "name": "faucetReserve",
          "docs": [
            "Хранилище faucet; пополняется обычным переводом или mint_to от mint authority."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  102,
                  97,
                  117,
                  99,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "initShareMetadata",
      "docs": [
        "Метаданные share-токена (Metaplex), чтобы кошельки показывали его название."
      ],
      "discriminator": [
        58,
        123,
        101,
        232,
        8,
        161,
        154,
        116
      ],
      "accounts": [
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault"
        },
        {
          "name": "shareMint",
          "relations": [
            "vault"
          ]
        },
        {
          "name": "metadata",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  116,
                  97,
                  100,
                  97,
                  116,
                  97
                ]
              },
              {
                "kind": "const",
                "value": [
                  11,
                  112,
                  101,
                  177,
                  227,
                  209,
                  124,
                  69,
                  56,
                  157,
                  82,
                  127,
                  107,
                  4,
                  195,
                  205,
                  88,
                  184,
                  108,
                  115,
                  26,
                  160,
                  253,
                  181,
                  73,
                  182,
                  209,
                  188,
                  3,
                  248,
                  41,
                  70
                ]
              },
              {
                "kind": "account",
                "path": "shareMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                11,
                112,
                101,
                177,
                227,
                209,
                124,
                69,
                56,
                157,
                82,
                127,
                107,
                4,
                195,
                205,
                88,
                184,
                108,
                115,
                26,
                160,
                253,
                181,
                73,
                182,
                209,
                188,
                3,
                248,
                41,
                70
              ]
            }
          }
        },
        {
          "name": "tokenMetadataProgram",
          "address": "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        },
        {
          "name": "rent",
          "address": "SysvarRent111111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "openMember",
      "docs": [
        "Неделя 8. Пользователь заводит свою «карточку» в vault."
      ],
      "discriminator": [
        22,
        164,
        33,
        7,
        115,
        77,
        199,
        120
      ],
      "accounts": [
        {
          "name": "user",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "member",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  109,
                  98,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              },
              {
                "kind": "account",
                "path": "user"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "openPosition",
      "docs": [
        "Неделя 13. Открыть позицию vault в CLMM-пуле в диапазоне [tick_lower, tick_upper].",
        "amount_*_max — сколько токенов vault максимум готов отдать в позицию."
      ],
      "discriminator": [
        135,
        128,
        47,
        77,
        15,
        152,
        240,
        49
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "vault",
          "relations": [
            "strategy"
          ]
        },
        {
          "name": "strategy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  116,
                  114,
                  97,
                  116,
                  101,
                  103,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "authority",
          "docs": [
            "PDA без данных: платит ренту в Raydium и подписывает перевод из рабочих счетов."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  117,
                  116,
                  104,
                  111,
                  114,
                  105,
                  116,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "baseMint",
          "relations": [
            "vault"
          ]
        },
        {
          "name": "quoteMint",
          "relations": [
            "strategy"
          ]
        },
        {
          "name": "baseReserve",
          "writable": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "quoteReserve",
          "writable": true,
          "relations": [
            "strategy"
          ]
        },
        {
          "name": "workBase",
          "docs": [
            "Рабочие счета authority: сюда vault переводит максимум для позиции, остаток возвращается."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  111,
                  114,
                  107
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              },
              {
                "kind": "account",
                "path": "baseMint"
              }
            ]
          }
        },
        {
          "name": "workQuote",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  111,
                  114,
                  107
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              },
              {
                "kind": "account",
                "path": "quoteMint"
              }
            ]
          }
        },
        {
          "name": "clmmProgram",
          "address": "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"
        },
        {
          "name": "poolState",
          "writable": true
        },
        {
          "name": "protocolPosition"
        },
        {
          "name": "tickArrayLower",
          "writable": true
        },
        {
          "name": "tickArrayUpper",
          "writable": true
        },
        {
          "name": "personalPosition",
          "writable": true
        },
        {
          "name": "positionNftMint",
          "docs": [
            "Новый mint NFT позиции — ключ генерирует клиент и подписывает им транзакцию."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "positionNftAccount",
          "writable": true
        },
        {
          "name": "poolVaultBase",
          "writable": true
        },
        {
          "name": "poolVaultQuote",
          "writable": true
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "tokenProgram2022",
          "address": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        },
        {
          "name": "rent",
          "address": "SysvarRent111111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "tickLower",
          "type": "i32"
        },
        {
          "name": "tickUpper",
          "type": "i32"
        },
        {
          "name": "tickArrayLowerStart",
          "type": "i32"
        },
        {
          "name": "tickArrayUpperStart",
          "type": "i32"
        },
        {
          "name": "liquidity",
          "type": "u128"
        },
        {
          "name": "amountBaseMax",
          "type": "u64"
        },
        {
          "name": "amountQuoteMax",
          "type": "u64"
        }
      ]
    },
    {
      "name": "setAdmin",
      "docs": [
        "Передать права администратора vault другому кошельку."
      ],
      "discriminator": [
        251,
        163,
        0,
        52,
        91,
        194,
        187,
        92
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "vault",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "newAdmin",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "setPool",
      "docs": [
        "Неделя 12. Привязать vault к CLMM-пулу Raydium и создать хранилище второго токена."
      ],
      "discriminator": [
        119,
        30,
        14,
        180,
        115,
        225,
        167,
        238
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "vault"
        },
        {
          "name": "strategy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  116,
                  114,
                  97,
                  116,
                  101,
                  103,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "poolState"
        },
        {
          "name": "baseMint",
          "relations": [
            "vault"
          ]
        },
        {
          "name": "quoteMint"
        },
        {
          "name": "quoteReserve",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  114,
                  101,
                  115,
                  101,
                  114,
                  118,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              },
              {
                "kind": "account",
                "path": "quoteMint"
              }
            ]
          }
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "swap",
      "docs": [
        "Неделя 12. Обмен через пул Raydium (CPI swap_v2), только администратор.",
        "min_amount_out — защита от slippage: если пул отдаст меньше, обмен отменяется."
      ],
      "discriminator": [
        248,
        198,
        158,
        145,
        225,
        117,
        135,
        200
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "vault",
          "relations": [
            "strategy"
          ]
        },
        {
          "name": "strategy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  116,
                  114,
                  97,
                  116,
                  101,
                  103,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "position",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "baseMint",
          "relations": [
            "vault"
          ]
        },
        {
          "name": "quoteMint",
          "relations": [
            "strategy"
          ]
        },
        {
          "name": "baseReserve",
          "writable": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "quoteReserve",
          "writable": true,
          "relations": [
            "strategy"
          ]
        },
        {
          "name": "clmmProgram",
          "address": "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"
        },
        {
          "name": "ammConfig"
        },
        {
          "name": "poolState",
          "writable": true
        },
        {
          "name": "poolVaultBase",
          "writable": true
        },
        {
          "name": "poolVaultQuote",
          "writable": true
        },
        {
          "name": "observationState",
          "writable": true
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "tokenProgram2022",
          "address": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
        },
        {
          "name": "memoProgram",
          "address": "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
        }
      ],
      "args": [
        {
          "name": "amountIn",
          "type": "u64"
        },
        {
          "name": "minAmountOut",
          "type": "u64"
        },
        {
          "name": "baseToQuote",
          "type": "bool"
        }
      ]
    },
    {
      "name": "withdraw",
      "docs": [
        "Неделя 10. Вернуть share-токены и забрать свою долю (CPI: burn + transfer от имени PDA)."
      ],
      "discriminator": [
        183,
        18,
        70,
        156,
        148,
        109,
        161,
        34
      ],
      "accounts": [
        {
          "name": "user",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "member"
          ]
        },
        {
          "name": "member",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  109,
                  98,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              },
              {
                "kind": "account",
                "path": "user"
              }
            ]
          }
        },
        {
          "name": "strategy",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  116,
                  114,
                  97,
                  116,
                  101,
                  103,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "vault"
              }
            ]
          }
        },
        {
          "name": "baseMint",
          "relations": [
            "vault"
          ]
        },
        {
          "name": "shareMint",
          "writable": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "baseReserve",
          "writable": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "userBase",
          "docs": [
            "Куда вернуть базовый токен."
          ],
          "writable": true
        },
        {
          "name": "userShares",
          "docs": [
            "Откуда сжечь share-токены."
          ],
          "writable": true
        },
        {
          "name": "tokenProgram"
        }
      ],
      "args": [
        {
          "name": "shares",
          "type": "u64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "faucetClaim",
      "discriminator": [
        88,
        39,
        189,
        221,
        15,
        215,
        24,
        248
      ]
    },
    {
      "name": "member",
      "discriminator": [
        54,
        19,
        162,
        21,
        29,
        166,
        17,
        198
      ]
    },
    {
      "name": "strategy",
      "discriminator": [
        174,
        110,
        39,
        119,
        82,
        106,
        169,
        102
      ]
    },
    {
      "name": "vault",
      "discriminator": [
        211,
        8,
        232,
        43,
        2,
        152,
        117,
        119
      ]
    },
    {
      "name": "vaultPosition",
      "discriminator": [
        122,
        109,
        193,
        63,
        69,
        148,
        90,
        237
      ]
    }
  ],
  "events": [
    {
      "name": "adminChanged",
      "discriminator": [
        232,
        34,
        31,
        226,
        62,
        18,
        19,
        114
      ]
    },
    {
      "name": "deposited",
      "discriminator": [
        111,
        141,
        26,
        45,
        161,
        35,
        100,
        57
      ]
    },
    {
      "name": "feesCollected",
      "discriminator": [
        233,
        23,
        117,
        225,
        107,
        178,
        254,
        8
      ]
    },
    {
      "name": "positionClosed",
      "discriminator": [
        157,
        163,
        227,
        228,
        13,
        97,
        138,
        121
      ]
    },
    {
      "name": "positionOpened",
      "discriminator": [
        237,
        175,
        243,
        230,
        147,
        117,
        101,
        121
      ]
    },
    {
      "name": "swapped",
      "discriminator": [
        217,
        52,
        52,
        83,
        147,
        135,
        96,
        109
      ]
    },
    {
      "name": "withdrawn",
      "discriminator": [
        20,
        89,
        223,
        198,
        194,
        124,
        219,
        13
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "zeroAmount",
      "msg": "Сумма должна быть больше нуля"
    },
    {
      "code": 6001,
      "name": "notAdmin",
      "msg": "Действие доступно только администратору vault"
    },
    {
      "code": 6002,
      "name": "mathOverflow",
      "msg": "Арифметическое переполнение"
    },
    {
      "code": 6003,
      "name": "insufficientShares",
      "msg": "Недостаточно share-токенов"
    },
    {
      "code": 6004,
      "name": "wrongPool",
      "msg": "Аккаунт не принадлежит пулу Raydium из стратегии"
    },
    {
      "code": 6005,
      "name": "slippageExceeded",
      "msg": "Пул отдал меньше заданного минимума (slippage)"
    },
    {
      "code": 6006,
      "name": "fundsDeployed",
      "msg": "Средства vault в работе (второй токен или позиция): депозит и вывод временно закрыты"
    },
    {
      "code": 6007,
      "name": "positionAlreadyOpen",
      "msg": "Позиция уже открыта — сначала закройте её"
    },
    {
      "code": 6008,
      "name": "positionNotOpen",
      "msg": "Позиция не открыта"
    },
    {
      "code": 6009,
      "name": "invalidAdmin",
      "msg": "Некорректный адрес нового администратора"
    },
    {
      "code": 6010,
      "name": "faucetEmpty",
      "msg": "В faucet закончились тестовые токены"
    }
  ],
  "types": [
    {
      "name": "adminChanged",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "oldAdmin",
            "type": "pubkey"
          },
          {
            "name": "newAdmin",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "deposited",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "shares",
            "type": "u64"
          },
          {
            "name": "totalAssetsBefore",
            "type": "u64"
          },
          {
            "name": "shareSupplyBefore",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "faucetClaim",
      "docs": [
        "Отметка, что кошелёк уже получил тестовые токены из faucet. PDA: [\"claim\", vault, user]."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "feesCollected",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feeBase",
            "type": "u64"
          },
          {
            "name": "feeQuote",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "member",
      "docs": [
        "Карточка пользователя. PDA: [\"member\", vault, owner] —",
        "адрес вычисляется из кошелька, список пользователей хранить не нужно."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "deposited",
            "docs": [
              "Сколько базового токена пользователь внёс (за вычетом выведенного)."
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "positionClosed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "liquidity",
            "type": "u128"
          },
          {
            "name": "gotBase",
            "type": "u64"
          },
          {
            "name": "gotQuote",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "positionOpened",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "nftMint",
            "type": "pubkey"
          },
          {
            "name": "tickLower",
            "type": "i32"
          },
          {
            "name": "tickUpper",
            "type": "i32"
          },
          {
            "name": "liquidity",
            "type": "u128"
          },
          {
            "name": "baseUsed",
            "type": "u64"
          },
          {
            "name": "quoteUsed",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "strategy",
      "docs": [
        "Стратегия vault (неделя 12+). PDA: [\"strategy\", vault].",
        "Отдельный аккаунт, чтобы не мигрировать уже созданный Vault."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "pool",
            "docs": [
              "CLMM-пул Raydium, с которым работает vault."
            ],
            "type": "pubkey"
          },
          {
            "name": "quoteMint",
            "docs": [
              "Второй токен пула."
            ],
            "type": "pubkey"
          },
          {
            "name": "quoteReserve",
            "docs": [
              "Хранилище второго токена (владелец — PDA vault), seeds [\"reserve\", vault, quote_mint]."
            ],
            "type": "pubkey"
          },
          {
            "name": "locked",
            "docs": [
              "true, пока часть средств не в базовом токене (лежит quote или открыта позиция).",
              "Тогда депозит и вывод закрыты: баланс base_reserve не отражает всю стоимость vault,",
              "и доля посчиталась бы неверно (упрощение учебной версии, см. README недели 13)."
            ],
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "swapped",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "baseToQuote",
            "type": "bool"
          },
          {
            "name": "amountIn",
            "type": "u64"
          },
          {
            "name": "received",
            "type": "u64"
          },
          {
            "name": "minAmountOut",
            "type": "u64"
          },
          {
            "name": "quoteReserveAfter",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "vault",
      "docs": [
        "Настройки vault. PDA: [\"vault\", base_mint].",
        "Этот же адрес — authority share-токена и хранилища: подписать за него может только программа."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "docs": [
              "Кто управляет средствами (обмен, позиция в пуле). Забрать токены себе он не может."
            ],
            "type": "pubkey"
          },
          {
            "name": "baseMint",
            "docs": [
              "Токен, который принимает vault."
            ],
            "type": "pubkey"
          },
          {
            "name": "shareMint",
            "docs": [
              "Share-токен — квитанция о доле. Выпускает только программа."
            ],
            "type": "pubkey"
          },
          {
            "name": "baseReserve",
            "docs": [
              "Хранилище базового токена (token account, владелец — PDA vault)."
            ],
            "type": "pubkey"
          },
          {
            "name": "totalDeposited",
            "docs": [
              "Сколько базового токена внесено за всё время (минус выведенное)."
            ],
            "type": "u64"
          },
          {
            "name": "memberCount",
            "docs": [
              "Сколько карточек открыто."
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "shareMintBump",
            "type": "u8"
          },
          {
            "name": "baseReserveBump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "vaultPosition",
      "docs": [
        "Позиция vault в CLMM-пуле (неделя 13). PDA: [\"position\", vault].",
        "",
        "Владелец NFT позиции — PDA [\"authority\", vault]: системный аккаунт без данных.",
        "Он нужен, потому что в Raydium open_position один и тот же `payer` и платит ренту новых",
        "аккаунтов (system transfer), и подписывает перевод токенов. Аккаунт `Vault` с данными",
        "источником system transfer быть не может, а пустой PDA — может (invoke_signed)."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "nftMint",
            "type": "pubkey"
          },
          {
            "name": "tickLower",
            "type": "i32"
          },
          {
            "name": "tickUpper",
            "type": "i32"
          },
          {
            "name": "liquidity",
            "type": "u128"
          },
          {
            "name": "isOpen",
            "type": "bool"
          },
          {
            "name": "feesBaseTotal",
            "docs": [
              "Сколько комиссий собрано за всё время (в единицах токенов)."
            ],
            "type": "u64"
          },
          {
            "name": "feesQuoteTotal",
            "type": "u64"
          },
          {
            "name": "openedCount",
            "docs": [
              "Сколько позиций открыто за всё время (счётчик ребалансировок)."
            ],
            "type": "u32"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "withdrawn",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "shares",
            "type": "u64"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "totalAssetsBefore",
            "type": "u64"
          },
          {
            "name": "shareSupplyBefore",
            "type": "u64"
          }
        ]
      }
    }
  ]
};
