// GENERATED FILE — DO NOT EDIT.
//
// Generated from schemas/*.json, the OUI integrator contract, by @ouispec/contract.
// Edit the schemas, then: pnpm generate (in packages/contract).

import type { ContractSchemaDocument } from '../schema-document.js';

/** Every schema of the contract, by file name, exactly as `schemas/` holds it. */
export const CONTRACT_SCHEMAS = {
  'json-schema.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/json-schema.json",
    "title": "JsonSchema",
    "description": "The subset of JSON Schema (draft 2020-12) every capability declares its input and values in. It is what assistant tool inputs are written in, so a declared or derived schema is used as is. `x-unit` names the unit a number is in: `px`, `%`, `°`; `x-space` names the frame it is measured in; `x-rows` and `x-ref` say which lists hold addressable rows and which inputs address them; `x-row-of` says which list of a control's rows an input names; `x-routes` says which pages a navigation query belongs to.",
    "type": "object",
    "properties": {
      "type": {
        "anyOf": [
          {
            "$ref": "#/$defs/JsonSchemaType"
          },
          {
            "type": "array",
            "items": {
              "$ref": "#/$defs/JsonSchemaType"
            }
          }
        ]
      },
      "description": {
        "type": "string"
      },
      "enum": {
        "type": "array",
        "items": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "number"
            },
            {
              "type": "boolean"
            },
            {
              "type": "null"
            }
          ]
        }
      },
      "const": {
        "anyOf": [
          {
            "type": "string"
          },
          {
            "type": "number"
          },
          {
            "type": "boolean"
          },
          {
            "type": "null"
          }
        ]
      },
      "properties": {
        "type": "object",
        "additionalProperties": {
          "$ref": "#"
        }
      },
      "required": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "additionalProperties": {
        "anyOf": [
          {
            "type": "boolean"
          },
          {
            "$ref": "#"
          }
        ]
      },
      "items": {
        "$ref": "#"
      },
      "minItems": {
        "type": "number"
      },
      "maxItems": {
        "type": "number"
      },
      "uniqueItems": {
        "description": "No two items are the same.",
        "type": "boolean"
      },
      "minimum": {
        "type": "number"
      },
      "maximum": {
        "type": "number"
      },
      "multipleOf": {
        "type": "number"
      },
      "minLength": {
        "type": "number"
      },
      "maxLength": {
        "type": "number"
      },
      "pattern": {
        "type": "string"
      },
      "format": {
        "description": "A string's format: `date`, `time`, `email`, `uri`, or `oui-attachment`, an input that takes a file the user attached (OUI spec §7.3.11): the agent passes the attachment's id, and the client hands the action the file or its text, as `x-oui-attachment` declares.",
        "type": "string"
      },
      "oneOf": {
        "type": "array",
        "items": {
          "$ref": "#"
        }
      },
      "anyOf": {
        "type": "array",
        "items": {
          "$ref": "#"
        }
      },
      "default": {
        "$comment": "ts: unknown"
      },
      "x-unit": {
        "description": "The unit a number is in: `px`, `%`, `°`.",
        "type": "string"
      },
      "x-engine-parameter": {
        "description": "On a room action's input property: the setting of the action's engine it sets, by the setting's id in the app's engine catalog (`engine-catalog.json`). The generator gives the property that setting's range, unit, options, default and words where the room's own schema leaves them out, and refuses an id none of the capability's engines has.",
        "type": "string",
        "minLength": 1
      },
      "x-space": {
        "description": "The frame a length, a point or a fraction is measured in, in the room's own words: `artboard` (from its top left), `canvas`, `layer` (the layer's own content), `artboard-fraction` (0–1 of the artboard's width and height). A room names its spaces in its description or a recipe.",
        "type": "string"
      },
      "x-rows": {
        "description": "On an array of objects in an observation: the list is a collection the assistant addresses rows of (a document's layers, its artboards). It names the property each row is addressed by and the one a person calls it by, so a list too long for the page state keeps an index of every row instead of a count, and a title given where an id is expected resolves to its row.",
        "$ref": "#/$defs/RowList"
      },
      "x-ref": {
        "description": "On a string (or the items of an array of strings) in an action's input: the value addresses a row of one of the surface's `x-rows` lists, each named `<observation id>/<list property>`, or `<observation id>` when the observation itself is the list. The row's id, or its exact title when one row has it.",
        "type": "array",
        "items": {
          "type": "string",
          "minLength": 1
        },
        "minItems": 1
      },
      "x-row-of": {
        "description": "On a string in an action's input: the value names a row of the list at this place in its surface's observations, `<observation id>/<path>`: a page's list of a control's rows is `state/lists/<control id>`. The row's key, or its exact title when one row has it. It is how an assistant's index of the page says, on the action's own line, which rows it takes, so the assistant acts without first asking for the definition. `x-ref` says the same of an `x-rows` list.",
        "type": "string",
        "minLength": 1
      },
      "x-routes": {
        "description": "On one alternative of the generated `app.navigate` action's `query`: the routes whose page takes that query (`/dashboard/service-lane`). The page declares it (`page-query.json`); the navigation runtime checks a call's query against the alternative of the route it goes to.",
        "type": "array",
        "items": {
          "type": "string",
          "minLength": 1
        },
        "minItems": 1
      },
      "x-enum-titles": {
        "description": "The titles of an `enum`'s values, in its order: what a person reads each option as, where that says something its value does not (a song's section `a1` is \"Chorus · 0:19–0:38\", a language `hi` is \"Hindi\"). A choice whose options a page gives at run time carries it, so an assistant's index of the page names each option by value and title (OUI spec §7.3.8, `choices`), the assistant chooses without first asking for the definition, and an answer that names an option by its title is matched to its value (OUI spec §4.3). It may name fewer values than the enum has, its first.",
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "x-enum-omitted": {
        "description": "How many allowed values a shortened `enum` leaves out. Only in the page state, where a row's options are summarised; a tool's input schema always lists every value.",
        "type": "number"
      },
      "x-oui-attachment": {
        "description": "On a string with `format: oui-attachment`: what the action takes once the client resolves the attachment's id. `as`: `file` (a `File`, as the user's own file choice produces) or `text` (the file's text, for an input that takes markup or JSON). `mediaTypes`: the types it accepts, `type/*` for a family; any when absent.",
        "type": "object",
        "properties": {
          "as": {
            "type": "string",
            "enum": [
              "file",
              "text"
            ]
          },
          "mediaTypes": {
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            }
          }
        },
        "required": [
          "as"
        ],
        "additionalProperties": false
      }
    },
    "$defs": {
      "RowList": {
        "description": "How the rows of a list are addressed and indexed.",
        "type": "object",
        "properties": {
          "ref": {
            "description": "The property of a row that actions address it by (`id`), or a dotted path to it (`item.key`).",
            "type": "string",
            "minLength": 1
          },
          "title": {
            "description": "The property of a row a person calls it by (`name`), or a dotted path to it (`item.title`).",
            "type": "string",
            "minLength": 1
          },
          "index": {
            "description": "The other properties an index row keeps, each a property or a dotted path: the few that tell rows apart (a layer's kind, the artboard it is on, the display a fact row belongs to).",
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "selection": {
            "description": "The property beside the list, in the same object, that holds the refs of the rows the person has selected. Selected rows are kept whole however short the list gets.",
            "type": "string"
          }
        },
        "required": [
          "ref",
          "title"
        ],
        "additionalProperties": false
      },
      "JsonSchemaType": {
        "description": "A JSON Schema type name.",
        "enum": [
          "object",
          "array",
          "string",
          "number",
          "integer",
          "boolean",
          "null"
        ]
      }
    }
  } as ContractSchemaDocument,
  'action-effect.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/action-effect.json",
    "title": "ActionEffect",
    "description": "What using an action does: one vocabulary for a design-system control's binding, a room catalog's entry and a generated API tool, so a page control, a room action and an API call are told apart by what they change, never by where they are declared.\n\n| Effect | What it changes | Access |\n|---|---|---|\n| `view`, `selection`, `navigate`, `open` | What is shown | read |\n| `edit` | The document, one undo step | write |\n| `file` | Imports or exports a file | write |\n| `mutate` | Backend data, through an API operation | write |\n| `job` | Starts work that outlives the call, settled on its outcome | write |\n| `transaction` | An irreversible external act: an order, a payment, a send, a publish | write, approved |\n\nA `transaction`, and any `write` declared `destructive`, runs only on an approval the person gave, bound to the call.",
    "oneOf": [
      {
        "$ref": "#/$defs/SimpleEffect"
      },
      {
        "description": "Goes to another page: a route pattern from the app's routes. `carries` says what that page receives from this one, in words, when it is handed something: a hand-off (\"the picture, as the clip's first frame\").",
        "type": "object",
        "properties": {
          "kind": {
            "const": "navigate"
          },
          "to": {
            "type": "string",
            "minLength": 1
          },
          "carries": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "kind",
          "to"
        ],
        "additionalProperties": false
      },
      {
        "description": "Opens a container on the page: the binding id of a dialog, drawer, popover or tab set.",
        "type": "object",
        "properties": {
          "kind": {
            "const": "open"
          },
          "container": {
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "kind",
          "container"
        ],
        "additionalProperties": false
      },
      {
        "description": "Changes backend data through an API operation, by its `operationId` (`updateVoice`).",
        "type": "object",
        "properties": {
          "kind": {
            "const": "mutate"
          },
          "operation": {
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "kind",
          "operation"
        ],
        "additionalProperties": false
      },
      {
        "description": "Starts work that outlives the call, such as a GPU job. The handler returns `{ ok: true, pending: { jobId } }`; the action is reported done only when the job's completion arrives, failed when it fails, and never done when it has not finished within `timeoutMs` (default 5 minutes). Its states are `JobStatus`.",
        "type": "object",
        "properties": {
          "kind": {
            "const": "job"
          },
          "estimatedDuration": {
            "type": "string"
          },
          "timeoutMs": {
            "type": "number",
            "exclusiveMinimum": 0
          }
        },
        "required": [
          "kind"
        ],
        "additionalProperties": false
      },
      {
        "description": "An irreversible external act: an order placed, a payment made, a message sent, something published. Modelled on `job`: its handler may return `pending: { jobId }` and it settles on the outcome. It always needs the person's approval of the exact call, which no policy waives.\n\n- `operation`: the API operation it goes through, when it is one.\n- `approvalMinutes`: how long an approval of it lasts, at most 30 (default 5).",
        "type": "object",
        "properties": {
          "kind": {
            "const": "transaction"
          },
          "operation": {
            "type": "string",
            "minLength": 1
          },
          "estimatedDuration": {
            "type": "string"
          },
          "timeoutMs": {
            "type": "number",
            "exclusiveMinimum": 0
          },
          "approvalMinutes": {
            "type": "integer",
            "minimum": 1,
            "maximum": 30
          }
        },
        "required": [
          "kind"
        ],
        "additionalProperties": false
      }
    ],
    "$defs": {
      "SimpleEffect": {
        "description": "An effect that needs nothing but its name.",
        "enum": [
          "view",
          "selection",
          "edit",
          "file"
        ]
      },
      "ActionEffectKind": {
        "description": "The effect kinds, in the order of the table above. The vocabulary, what each one may change, and what needs the person's approval are OUI's (`oui-spec`).",
        "enum": [
          "view",
          "selection",
          "navigate",
          "open",
          "edit",
          "file",
          "mutate",
          "job",
          "transaction"
        ]
      },
      "EffectAccess": {
        "description": "Whether an effect only changes what is shown (`read`), or changes something (`write`). An action that declares no effect is a `write`.",
        "enum": [
          "read",
          "write"
        ]
      },
      "JobStatus": {
        "description": "Where an action whose effect is `job` or `transaction` is:\n\n- `started`: the handler returned; the job is tracked from this moment, so an outcome that arrives before the first poll is kept.\n- `running`: still going; the runtime polls the app's `JobTracker`.\n- `complete`: the job's declared completion arrived; the result exists.\n- `failed`: its declared failure arrived; the result never will.\n- `timeout`: it did not finish within `timeoutMs`. A failure, never a late success.\n- `unverified`: no `JobTracker`, or no job id to follow: the work was started but cannot be confirmed from the page.",
        "enum": [
          "started",
          "running",
          "complete",
          "failed",
          "timeout",
          "unverified"
        ]
      },
      "JobOutcome": {
        "description": "A job's end, as the assistant is told it. `complete` means the result exists; `failed` that it never will. A `complete` outcome carries the declared result fields beside its job id.",
        "oneOf": [
          {
            "type": "object",
            "properties": {
              "status": {
                "const": "complete"
              },
              "jobId": {
                "type": "string"
              }
            },
            "required": [
              "status",
              "jobId"
            ],
            "additionalProperties": true
          },
          {
            "type": "object",
            "properties": {
              "status": {
                "const": "failed"
              },
              "jobId": {
                "type": "string"
              },
              "error": {
                "type": "string"
              }
            },
            "required": [
              "status",
              "jobId",
              "error"
            ],
            "additionalProperties": false
          }
        ]
      },
      "JobSettlement": {
        "description": "What an action that settles on a job reports, from its first answer to its last: `started` (with the job id when the handler gave one), `running` while it polls, then the `JobOutcome`, or `unverified`. A `timeout` is reported as the error `TIMEOUT`, never as data.",
        "oneOf": [
          {
            "type": "object",
            "properties": {
              "status": {
                "const": "started"
              },
              "jobId": {
                "type": "string"
              }
            },
            "required": [
              "status"
            ],
            "additionalProperties": true
          },
          {
            "type": "object",
            "properties": {
              "status": {
                "const": "running"
              },
              "jobId": {
                "type": "string"
              }
            },
            "required": [
              "status",
              "jobId"
            ],
            "additionalProperties": false
          },
          {
            "$ref": "#/$defs/JobOutcome"
          },
          {
            "type": "object",
            "properties": {
              "status": {
                "const": "unverified"
              },
              "message": {
                "type": "string"
              }
            },
            "required": [
              "status",
              "message"
            ],
            "additionalProperties": false
          }
        ]
      }
    }
  } as ContractSchemaDocument,
  'agent-binding.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/agent-binding.json",
    "title": "AgentBinding",
    "description": "The semantic binding a design-system control carries: what the control means, in the user's terms, declared where the page uses it, as its `agent` prop.\n\nIt uses a room catalog entry's vocabulary (id, title and description; `ActionEffect`; `destructive`), so to the generator a page control and a room entry look the same. What is never written: the input schema, which is derived from the control's own props, and where the control is, which the generator derives from the page's component tree.\n\n**Every value is a build-time constant**. The generator reads bindings from source without running it, so each value is a literal, a `const` it can follow, a property of a constant object, a template literal or `+` over those, or a single-literal type read through the type checker. A value built by a call (`t('save')`, `format(...)`) is refused, naming the binding. A field's build-time `hint` and `placeholder` are added to its tool description the same way.",
    "type": "object",
    "properties": {
      "id": {
        "description": "Stable, globally unique, dotted and lower-kebab: `voices.library`, `voices.detail.engine`. The first segment is the area. The tool name is the id with `.` and `-` as `_`, at most 64 characters.",
        "type": "string",
        "pattern": "^[a-z][a-z0-9-]*(\\.[a-z0-9][a-z0-9-]*)+$"
      },
      "title": {
        "description": "Defaults to the control's visible label or aria-label.",
        "type": "string"
      },
      "description": {
        "description": "What using it does, for someone who cannot see the screen.",
        "type": "string",
        "minLength": 1
      },
      "effect": {
        "description": "What using it does: what reach paths, data and verification are derived from.",
        "$ref": "action-effect.json"
      },
      "rowEffects": {
        "description": "What each kind of row of an itemized control does, when its rows do different things (a result's hand-offs: one opens another page with the result, another reuses it here): the row kind, the part of the row's key after its last `:` (`gal_1:animate` is `animate`), to its effect. A navigate effect names the page and what it carries, so the assistant knows where each row leads and what goes with it. Only an itemized control declares it.",
        "type": "object",
        "propertyNames": {
          "pattern": "^[A-Za-z0-9][A-Za-z0-9_-]*$"
        },
        "additionalProperties": {
          "$ref": "action-effect.json"
        }
      },
      "destructive": {
        "description": "It removes or replaces something the person made; running it needs the person's approval.",
        "type": "boolean"
      },
      "confirm": {
        "description": "It changes what the person is working in (their account, project or role) rather than their work; the assistant asks before using it.",
        "type": "boolean"
      },
      "capability": {
        "description": "The capability it runs on, as the app's engine catalog (`models` in `oui.config.json`) names it: its knowledge says which engine does the work, and each engine's knowledge says where it is used. A build with a catalog refuses one it does not name.",
        "type": "string",
        "minLength": 1
      },
      "task": {
        "description": "Which of that capability's engines' tasks it does, by the task's id; absent when it does whatever the person chooses. Needs `capability`, and a build with a catalog refuses a task none of the capability's engines does.",
        "type": "string",
        "minLength": 1
      },
      "parameter": {
        "description": "For a field that sets one of the engine's settings: the setting's id. With a catalog, the field's input schema gets that setting's range (narrowed to the control's own), unit, options, default and words where the control's props leave them out, and the build refuses a setting none of the capability's engines has, or one whose type is not the field's. Needs `capability`.",
        "type": "string",
        "minLength": 1
      },
      "item": {
        "description": "Set when the control is one of a list's rows: which row.",
        "$ref": "#/$defs/AgentItem"
      }
    },
    "required": [
      "id",
      "description"
    ],
    "additionalProperties": false,
    "$defs": {
      "AgentItem": {
        "description": "One of several of the same control rendered from a list: which one it is.",
        "type": "object",
        "properties": {
          "key": {
            "description": "The id of what the row shows (a voice id, a project id).",
            "type": "string"
          },
          "title": {
            "description": "What the row is called on screen (the voice's name).",
            "type": "string"
          },
          "description": {
            "description": "What this row is, when the rows' meanings are only known at run time (a model's parameters, from its manifest). Shown with the row in the page state.",
            "type": "string"
          },
          "due": {
            "description": "When the row is, or was, due (an invoice's due date, a task's deadline), as the app's own data says: typed, so an agent ranks rows by lateness without reading on-screen text. Shown with the row in the page state, and kept on its index row when a long list is shortened.",
            "$ref": "#/$defs/AgentItemDue"
          }
        },
        "required": [
          "key",
          "title"
        ],
        "additionalProperties": false
      },
      "AgentItemDue": {
        "description": "A row's due date, typed. Both fields come from the app's own data: OUI never computes `overdue` from `at` or the clock.",
        "type": "object",
        "properties": {
          "at": {
            "description": "When the row is, or was, due: an ISO-8601 date-time with seconds and its offset (RFC 3339), like `2026-03-01T17:00:00Z` or `2026-03-01T09:00:00.000-08:00`.",
            "type": "string",
            "pattern": "^(\\d{4}-(0[13578]|1[02])-(0[1-9]|[12]\\d|3[01])|\\d{4}-(0[469]|11)-(0[1-9]|[12]\\d|30)|\\d{4}-02-(0[1-9]|1\\d|2[0-8])|(\\d{2}(0[48]|[2468][048]|[13579][26])|([02468][048]|[13579][26])00)-02-29)T([01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(\\.\\d+)?(Z|[+-]([01]\\d|2[0-3]):[0-5]\\d)$"
          },
          "overdue": {
            "description": "True once `at` has passed, as the app's own data decides it (an invoice paid on time is not overdue after its date).",
            "type": "boolean"
          }
        },
        "required": [
          "at",
          "overdue"
        ],
        "additionalProperties": false
      },
      "NonAgentBinding": {
        "description": "On a control the assistant must never operate — purely decorative, or chrome that duplicates a bound control. The reason is required and is reviewed like any other declaration.",
        "type": "object",
        "properties": {
          "nonAgent": {
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "nonAgent"
        ],
        "additionalProperties": false
      },
      "AgentProp": {
        "description": "The `agent` prop of a single-purpose control.",
        "anyOf": [
          {
            "$ref": "#"
          },
          {
            "$ref": "#/$defs/NonAgentBinding"
          }
        ]
      }
    }
  } as ContractSchemaDocument,
  'page-query.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/page-query.json",
    "title": "PageQuery",
    "description": "The query parameters a page reads from its address (`?view=declined&period=this_month`), each by name, declared once with `defineQuery` and read with `readQuery` (`@ouispec/bindings`). The generator reads the declaration where the page, a component it renders or an app hook they call reads it, and the generated `app.navigate` takes it, so the assistant opens the page already filtered to a question, in one call. A page that declares none takes its address as before.\n\n**Every value is a build-time constant**, as a binding's are: a literal, a `const` it can follow (an imported option list too), a property of a constant object, or a template literal or `+` over those.",
    "type": "object",
    "propertyNames": {
      "pattern": "^[A-Za-z][A-Za-z0-9_.-]{0,63}$"
    },
    "additionalProperties": {
      "$ref": "#/$defs/QueryParam"
    },
    "minProperties": 1,
    "$defs": {
      "QueryParam": {
        "description": "One query parameter: free text, a number, an on/off flag, a day, or one of a list of values.",
        "oneOf": [
          {
            "$ref": "#/$defs/QueryText"
          },
          {
            "$ref": "#/$defs/QueryNumber"
          },
          {
            "$ref": "#/$defs/QueryFlag"
          },
          {
            "$ref": "#/$defs/QueryDate"
          },
          {
            "$ref": "#/$defs/QueryChoice"
          }
        ]
      },
      "QueryText": {
        "description": "Free text: a name as the page shows it, a search.",
        "type": "object",
        "properties": {
          "type": {
            "const": "string"
          },
          "description": {
            "description": "What the value picks, for someone who cannot see the screen: what to pass and where it comes from.",
            "type": "string",
            "minLength": 1
          },
          "default": {
            "description": "What the page shows when the address leaves it out.",
            "type": "string"
          },
          "maxLength": {
            "type": "integer",
            "minimum": 1
          },
          "multiple": {
            "description": "It takes several values, written comma-separated in the address (`?tags=a,b`). A value cannot hold a comma.",
            "type": "boolean"
          }
        },
        "required": [
          "type",
          "description"
        ],
        "additionalProperties": false
      },
      "QueryNumber": {
        "description": "A number: a page of a list (`integer`, from 1), a minimum score.",
        "type": "object",
        "properties": {
          "type": {
            "enum": [
              "integer",
              "number"
            ]
          },
          "description": {
            "type": "string",
            "minLength": 1
          },
          "default": {
            "type": "number"
          },
          "minimum": {
            "type": "number"
          },
          "maximum": {
            "type": "number"
          },
          "unit": {
            "description": "The unit the number is in (`%`, `days`, `$`), as `x-unit` names it.",
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "type",
          "description"
        ],
        "additionalProperties": false
      },
      "QueryFlag": {
        "description": "On or off: `1` in the address is on, `0` or nothing is off (unless its default is on).",
        "type": "object",
        "properties": {
          "type": {
            "const": "boolean"
          },
          "description": {
            "type": "string",
            "minLength": 1
          },
          "default": {
            "type": "boolean"
          }
        },
        "required": [
          "type",
          "description"
        ],
        "additionalProperties": false
      },
      "QueryDate": {
        "description": "A day, `YYYY-MM-DD`.",
        "type": "object",
        "properties": {
          "type": {
            "const": "date"
          },
          "description": {
            "type": "string",
            "minLength": 1
          },
          "default": {
            "description": "`YYYY-MM-DD`.",
            "type": "string",
            "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
          }
        },
        "required": [
          "type",
          "description"
        ],
        "additionalProperties": false
      },
      "QueryChoice": {
        "description": "One of a list of values (a view, a period, a status): the list a select or tabs already show, by value and label.",
        "type": "object",
        "properties": {
          "values": {
            "description": "Every value the page takes, each a string or `{ value, label, description }`: the same option list its control renders.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/QueryValue"
            },
            "minItems": 1
          },
          "description": {
            "type": "string",
            "minLength": 1
          },
          "default": {
            "description": "One of `values`: what the page shows when the address leaves it out.",
            "type": "string"
          },
          "multiple": {
            "description": "It takes several of the values, comma-separated in the address (`?signals=a,b`).",
            "type": "boolean"
          }
        },
        "required": [
          "values",
          "description"
        ],
        "additionalProperties": false
      },
      "QueryValue": {
        "description": "One value of a choice: the value, or the value with what a person calls it and what it means.",
        "anyOf": [
          {
            "type": "string",
            "minLength": 1
          },
          {
            "type": "object",
            "properties": {
              "value": {
                "type": "string",
                "minLength": 1
              },
              "label": {
                "description": "What a person calls it (`Declined work`).",
                "type": "string"
              },
              "description": {
                "description": "What it means, when its label does not say.",
                "type": "string"
              }
            },
            "required": [
              "value"
            ]
          }
        ]
      }
    }
  } as ContractSchemaDocument,
  'control-kind-registration.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/control-kind-registration.json",
    "title": "ControlKindRegistration",
    "description": "A control kind a design system adds. `ControlKind` is closed: a design system adds a kind only by registering it, under an `x-` name. The registration ships in the design system's control table (`$kinds`), where the generator reads it, and the design system registers it at run time with `registerControlKind`, so the browser and the generator derive the same schema.",
    "type": "object",
    "properties": {
      "kind": {
        "$ref": "#/$defs/RegisteredControlKind"
      },
      "verb": {
        "description": "What using it does, as a tool description starts: \"Set the price range of\".",
        "type": "string",
        "minLength": 1,
        "pattern": "\\S"
      },
      "deriveSchema": {
        "$ref": "#/$defs/KindSchemaDerivation"
      }
    },
    "required": [
      "kind",
      "verb",
      "deriveSchema"
    ],
    "additionalProperties": false,
    "$defs": {
      "ControlKind": {
        "description": "The built-in control kinds, closed:\n\n- `button`: press it (buttons, toolbar buttons, menu items, a row's action).\n- `toggle`: set it on or off (switches, checkboxes).\n- `text`: type into it (inputs, text areas).\n- `number`: set a number (sliders, scrub fields).\n- `choice`: choose one of its options (selects, radio groups, preset tiles).\n- `multi-choice`: choose any of its options (multi-selects, checkbox groups, filter chips).\n- `color`: set a colour or paint (colour pickers, swatches).\n- `font`: choose a family and style (font pickers).\n- `tabs`: select a tab.\n- `date`: set a date.\n- `date-range`: set a start and an end date.\n- `file`: give it a file (upload zones, file buttons): the user's attached file, by its id, which the client resolves to a `File`.\n- `dialog`: close it. Opening is its trigger's.",
        "enum": [
          "button",
          "toggle",
          "text",
          "number",
          "choice",
          "multi-choice",
          "color",
          "font",
          "tabs",
          "date",
          "date-range",
          "file",
          "dialog"
        ]
      },
      "RegisteredControlKind": {
        "description": "A kind a design system registers: `x-` and lower-kebab, so it never collides with a built-in one.",
        "type": "string",
        "pattern": "^x-[a-z][a-z0-9]*(-[a-z0-9]+)*$",
        "$comment": "ts: `x-${string}`"
      },
      "AnyControlKind": {
        "description": "A built-in kind, or one a design system registers.",
        "anyOf": [
          {
            "$ref": "#/$defs/ControlKind"
          },
          {
            "$ref": "#/$defs/RegisteredControlKind"
          }
        ]
      },
      "SchemaPropName": {
        "description": "A key of `SchemaProps`: a prop a control's value schema is derived from.",
        "enum": [
          "min",
          "max",
          "step",
          "unit",
          "wrap",
          "options",
          "minLength",
          "maxLength",
          "pattern",
          "inputType",
          "paintKinds",
          "allowNone",
          "clearable",
          "accept",
          "multiple"
        ]
      },
      "ControlOption": {
        "description": "One option of a choice, tab set or menu, as the control shows it.",
        "type": "object",
        "properties": {
          "value": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "number"
              }
            ]
          },
          "title": {
            "type": "string"
          },
          "description": {
            "description": "What choosing the option means, as the control shows it beside its title. The input schema names it with the option, so the agent reads what the person reads.",
            "type": "string"
          },
          "disabled": {
            "type": "boolean"
          }
        },
        "required": [
          "value",
          "title"
        ],
        "additionalProperties": false
      },
      "SchemaProps": {
        "description": "The props a control's input schema is derived from, by the one derivation (`deriveInputSchema`) the browser runs on live props and the generator on the props it reads statically. A live schema may narrow the generated one but never widen it.",
        "type": "object",
        "properties": {
          "min": {
            "type": "number"
          },
          "max": {
            "type": "number"
          },
          "step": {
            "type": "number"
          },
          "unit": {
            "type": "string"
          },
          "wrap": {
            "description": "Wraps past either end: an angle, where 181° is −179°.",
            "type": "boolean"
          },
          "options": {
            "type": "array",
            "items": {
              "$ref": "#/$defs/ControlOption"
            }
          },
          "minLength": {
            "type": "number"
          },
          "maxLength": {
            "type": "number"
          },
          "pattern": {
            "type": "string"
          },
          "inputType": {
            "description": "An input's `type`: `email`, `url`, `number`, `password`…",
            "type": "string"
          },
          "paintKinds": {
            "description": "The paint kinds a colour control offers: `solid`, `linear`, `radial`.",
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "allowNone": {
            "description": "A colour control can be set to no paint.",
            "type": "boolean"
          },
          "clearable": {
            "description": "A choice that can be cleared (a toggleable tile grid).",
            "type": "boolean"
          },
          "accept": {
            "description": "The media types a file control takes, `type/*` for a family: an `<input accept>`'s types, without file extensions.",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            }
          },
          "multiple": {
            "description": "A file control that takes several files at once (an `<input multiple>`): its value is a list of files, and one call gives it every file.",
            "type": "boolean"
          }
        },
        "additionalProperties": false
      },
      "KindSchemaDerivation": {
        "description": "How a registered kind's value schema follows from a control's props, as data, so the browser and the generator derive it with the same function: the schema, and which of its keywords each prop sets, by JSON Pointer. `options` sets a keyword to the values of the options that are not disabled.\n\n```json\n{ \"schema\": { \"type\": \"object\", \"properties\": { \"low\": { \"type\": \"number\" }, \"high\": { \"type\": \"number\" } } },\n  \"props\": { \"/properties/low/minimum\": \"min\", \"/properties/high/maximum\": \"max\" } }\n```",
        "type": "object",
        "properties": {
          "schema": {
            "$ref": "json-schema.json"
          },
          "props": {
            "type": "object",
            "propertyNames": {
              "pattern": "^/"
            },
            "additionalProperties": {
              "$ref": "#/$defs/SchemaPropName"
            }
          }
        },
        "required": [
          "schema"
        ],
        "additionalProperties": false
      }
    }
  } as ContractSchemaDocument,
  'control-table.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/control-table.json",
    "title": "ControlTableFile",
    "description": "A design-system package's control table as it ships (`agent-controls.json`): each interactive export's `ControlDescriptor` by export name, and under `$kinds` the control kinds the design system registers, if any. The package declares the table next to its controls, writes it at build time, and names it in its `package.json` under `oui.agentControls` (`closure.agentControls` is read during the transition; declaring both is an error). The conformance kit holds every listed component to registering with the kind declared here.",
    "type": "object",
    "properties": {
      "$kinds": {
        "description": "The control kinds this design system registers.",
        "type": "array",
        "items": {
          "$ref": "control-kind-registration.json"
        }
      }
    },
    "propertyNames": {
      "anyOf": [
        {
          "const": "$kinds"
        },
        {
          "pattern": "^[A-Z][A-Za-z0-9]*$"
        }
      ]
    },
    "additionalProperties": {
      "$ref": "#/$defs/ControlDescriptor"
    },
    "$defs": {
      "ControlTable": {
        "description": "A design-system package's controls, by export name: the table without its `$kinds`.",
        "type": "object",
        "additionalProperties": {
          "$ref": "#/$defs/ControlDescriptor"
        }
      },
      "SlotDescriptor": {
        "description": "One slot of a composite: its kind and the callback it binds. `callback` absent: the slot is always interactive (a toast host's toasts, whatever the page passes). `rows`: the slot registers once per row the control renders (a table's rows, a filter bar's pills), so its action takes an `item`. `defaults`: what the slot always registers, over the component's (a table's sort can be cleared), so the declared schema is as wide as the live one. `schemaProps`: the component's props the slot's schema follows, as the component's own `schemaProps` do for it.",
        "type": "object",
        "properties": {
          "kind": {
            "$ref": "control-kind-registration.json#/$defs/AnyControlKind"
          },
          "callback": {
            "type": "string",
            "minLength": 1
          },
          "rows": {
            "type": "boolean"
          },
          "defaults": {
            "$ref": "control-kind-registration.json#/$defs/SchemaProps"
          },
          "schemaProps": {
            "description": "Props of the component the slot's schema is derived from, by `SchemaProps` key, over its `defaults`: an upload zone's `multiple` makes its choose slot take several files.",
            "$ref": "#/$defs/SchemaPropSources"
          }
        },
        "required": [
          "kind"
        ],
        "additionalProperties": false
      },
      "EntriesDescriptor": {
        "description": "An array prop whose entries carry their own `agent` (toolbar items, menu items, selection actions).",
        "type": "object",
        "properties": {
          "prop": {
            "type": "string",
            "minLength": 1
          },
          "kind": {
            "$ref": "control-kind-registration.json#/$defs/AnyControlKind"
          },
          "callback": {
            "type": "string",
            "minLength": 1
          },
          "titleKey": {
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "prop",
          "kind",
          "callback",
          "titleKey"
        ],
        "additionalProperties": false
      },
      "ControlDescriptor": {
        "description": "How the generator reads one design-system component where a page uses it: what kind of control it is, which of its props make it interactive, and where its schema, options, slots and nested bindings come from. The component itself registers through `useAgentBinding` with the same kind.",
        "type": "object",
        "properties": {
          "kind": {
            "description": "What a binding on the component itself makes. Absent when it binds only per slot or per entry.",
            "$ref": "control-kind-registration.json#/$defs/AnyControlKind"
          },
          "callbacks": {
            "description": "Props whose presence makes a use interactive — a use with one of them must be bound. Empty: always.",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            }
          },
          "schemaProps": {
            "description": "Props the schema is derived from, by `SchemaProps` key: the prop of the component each comes from.",
            "$ref": "#/$defs/SchemaPropSources"
          },
          "options": {
            "description": "Where the options come from: the prop, and the keys of each option's value and title.",
            "$ref": "#/$defs/OptionsSource"
          },
          "slots": {
            "description": "A composite with several callbacks: slot name → its kind and the callback it binds.",
            "type": "object",
            "additionalProperties": {
              "$ref": "#/$defs/SlotDescriptor"
            }
          },
          "entries": {
            "$ref": "#/$defs/EntriesDescriptor"
          },
          "rows": {
            "description": "The control registers one binding per row it renders (a selectable grid), so its action takes an `item`.",
            "type": "boolean"
          },
          "container": {
            "description": "A container: a dialog whose prop says whether it shows, or a tab set whose prop selects a panel.",
            "type": "object",
            "properties": {
              "kind": {
                "enum": [
                  "dialog",
                  "tabs"
                ]
              },
              "stateProp": {
                "type": "string",
                "minLength": 1
              }
            },
            "required": [
              "kind",
              "stateProp"
            ],
            "additionalProperties": false
          },
          "defaults": {
            "description": "What the schema props are when the page leaves them out, as the component defaults them. The declared schema is the widest the control can take; the live one may only narrow it.",
            "$ref": "control-kind-registration.json#/$defs/SchemaProps"
          },
          "display": {
            "description": "It reports what it shows (`useAgentFacts`): its facts by label, under a binding the page declares, which the manifest records as one of the page's `displays`. One that only shows facts (a clip's parameters, a stat) has no `kind`, `slots` or `entries`: it is not a control, so a use without a binding is not unbound. A control or a composite that also reports what it shows (a card bound to open, a list) keeps its `kind`, `slots` or `entries` beside it. It reports under its own `agent`; a composite, under its `agent`'s `slot` binding when the page gives one, else under the first of its `parts` the page bound (as that row, when the composite has an `item`).",
            "type": "object",
            "properties": {
              "itemsProp": {
                "description": "An array prop that holds its facts, each labelled by `labelKey`.",
                "type": "string",
                "minLength": 1
              },
              "labelKey": {
                "description": "The key of each entry of `itemsProp` that holds its label.",
                "type": "string",
                "minLength": 1
              },
              "labels": {
                "description": "Labels of facts it reports that the page does not write (a stat's `Change`), which the manifest records with the display.",
                "type": "array",
                "items": {
                  "type": "string",
                  "minLength": 1
                }
              },
              "slot": {
                "description": "A composite's: the key of its `agent` that names what it shows apart from its controls (`facts`), as `{ id, description }`.",
                "type": "string",
                "minLength": 1
              },
              "parts": {
                "description": "A composite's: the slots whose binding it reports under, in order, when the page gives no `slot` binding.",
                "type": "array",
                "items": {
                  "type": "string",
                  "minLength": 1
                }
              }
            },
            "dependentRequired": {
              "itemsProp": [
                "labelKey"
              ],
              "labelKey": [
                "itemsProp"
              ]
            },
            "additionalProperties": false
          },
          "titleProps": {
            "description": "Props that give a default title, in order. `children` means the element's text.",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            }
          }
        },
        "required": [
          "callbacks",
          "titleProps"
        ],
        "additionalProperties": false
      },
      "OptionsSource": {
        "description": "Where a control's options come from: the prop that holds them, and the keys of each option's value, title and, when it has one, description.",
        "type": "object",
        "properties": {
          "prop": {
            "type": "string",
            "minLength": 1
          },
          "value": {
            "type": "string",
            "minLength": 1
          },
          "title": {
            "type": "string",
            "minLength": 1
          },
          "description": {
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "prop",
          "value",
          "title"
        ],
        "additionalProperties": false
      },
      "OuiPackageDeclaration": {
        "description": "What a package declares to the generator under the `oui` key of its `package.json`: its control table, its room catalog, and the components only the person may use. During the transition the generator and the kit also read `closure.agentControls` and `closure.agentCatalog`; a package declaring a key under both `oui` and `closure` is an error.",
        "type": "object",
        "properties": {
          "agentControls": {
            "description": "The path of the package's control table, relative to the package.",
            "type": "string",
            "minLength": 1
          },
          "agentCatalog": {
            "$ref": "room-catalog-data.json#/$defs/AgentCatalogManifestEntry"
          },
          "personOnly": {
            "description": "Export name → why only the person may use it, such as the approval card. The generator refuses an `agent` binding on one, in any package, a design system's included; a person-only export is in no control table.",
            "type": "object",
            "additionalProperties": {
              "type": "string",
              "minLength": 1
            }
          }
        },
        "additionalProperties": false
      },
      "SchemaPropSources": {
        "description": "Props a control's schema is derived from, by `SchemaProps` key (every key but `options`, which `OptionsSource` gives): the prop of the component each comes from.",
        "type": "object",
        "properties": {
          "min": {
            "type": "string"
          },
          "max": {
            "type": "string"
          },
          "step": {
            "type": "string"
          },
          "unit": {
            "type": "string"
          },
          "wrap": {
            "type": "string"
          },
          "minLength": {
            "type": "string"
          },
          "maxLength": {
            "type": "string"
          },
          "pattern": {
            "type": "string"
          },
          "inputType": {
            "type": "string"
          },
          "paintKinds": {
            "type": "string"
          },
          "allowNone": {
            "type": "string"
          },
          "clearable": {
            "type": "string"
          },
          "accept": {
            "type": "string"
          },
          "multiple": {
            "type": "string"
          }
        },
        "additionalProperties": false
      }
    }
  } as ContractSchemaDocument,
  'tier2-mapping.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/tier2-mapping.json",
    "title": "Tier2Mapping",
    "description": "A tier 2 mapping: how an app binds the controls of a third-party design system it does not own (MUI, Mantine, shadcn/Radix). It is a declaration, not handler code: `oui generate` emits one module per mapping into `<out>/bound/`. Each wrapper accepts `agent`, calls `useAgentBinding` with the app's own callback, returns that callback's result, and renders the third-party component unchanged. The emitted module ships its own control table and is treated exactly like a tier 1 package. On an enforced page, importing a mapped component straight from the third-party package fails the build.",
    "type": "object",
    "properties": {
      "$schema": {
        "type": "string"
      },
      "package": {
        "description": "The third-party package the controls are imported from (`@mantine/core`).",
        "type": "string",
        "minLength": 1
      },
      "controls": {
        "description": "Each mapped export, by its export name in that package.",
        "type": "object",
        "minProperties": 1,
        "propertyNames": {
          "pattern": "^[A-Z][A-Za-z0-9]*$"
        },
        "additionalProperties": {
          "$ref": "#/$defs/Tier2Control"
        }
      }
    },
    "required": [
      "package",
      "controls"
    ],
    "additionalProperties": false,
    "$defs": {
      "ValueFrom": {
        "description": "Where the new value is in the callback's arguments: `{ \"arg\": 0 }` for Mantine's `onChange(value)`, `{ \"arg\": 1 }` for MUI's `onChange(event, value)`, and `{ \"arg\": 0, \"path\": \"target.value\" }` for a native-style event. The wrapper builds those arguments when the assistant sets the value, and reads them back when the person does.",
        "type": "object",
        "properties": {
          "arg": {
            "description": "The argument's position.",
            "type": "integer",
            "minimum": 0
          },
          "path": {
            "description": "A dotted path into that argument.",
            "type": "string",
            "pattern": "^[A-Za-z_$][A-Za-z0-9_$]*(\\.[A-Za-z_$][A-Za-z0-9_$]*)*$"
          }
        },
        "required": [
          "arg"
        ],
        "additionalProperties": false
      },
      "Tier2Part": {
        "description": "One part of a control exported under a namespace: the export path of that part (`Select.Root`, `Select.Item`, `Tabs.Tab`). A path is an export of the package, or one member of one (one dot at most).",
        "type": "object",
        "properties": {
          "export": {
            "description": "The part's export path: an export of the package, or one member of it, dotted (`Select.Item`).",
            "type": "string",
            "pattern": "^[A-Z][A-Za-z0-9]*(\\.[A-Z][A-Za-z0-9]*)?$"
          },
          "valueProp": {
            "description": "On an item part: the prop that is the option's value.",
            "type": "string",
            "minLength": 1
          },
          "titleProps": {
            "description": "On an item part: the props, in order, that give the option's title. `children` means its text.",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            }
          }
        },
        "required": [
          "export"
        ],
        "additionalProperties": false
      },
      "Tier2Control": {
        "description": "One mapped control. The bound wrapper reports the component's `disabled` prop, so a control the page disables is not offered (a disabled job control is still followed until its job settles).",
        "type": "object",
        "properties": {
          "kind": {
            "$ref": "control-kind-registration.json#/$defs/AnyControlKind"
          },
          "callbacks": {
            "description": "Props whose presence makes a use interactive. The first is the one a binding runs: for a value, with the arguments `valueFrom` describes; for a button or a dialog, with an event-shaped argument whose `isTrusted` is false.",
            "type": "array",
            "minItems": 1,
            "items": {
              "type": "string",
              "minLength": 1
            }
          },
          "valueFrom": {
            "description": "Required for every kind that takes a value (all but `button` and `dialog`).",
            "$ref": "#/$defs/ValueFrom"
          },
          "controlled": {
            "description": "The prop that shows the value. The generator reports every use of the control that does not pass it: there the handler would run, but the control would not show the new value.",
            "type": "string",
            "minLength": 1
          },
          "options": {
            "description": "Where the options come from: the prop, and the keys of each option's value and title.",
            "$ref": "control-table.json#/$defs/OptionsSource"
          },
          "titleProps": {
            "description": "Props that give a default title, in order. `children` means the element's text.",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            }
          },
          "schemaProps": {
            "description": "Props the value schema is derived from, by `SchemaProps` key.",
            "$ref": "control-table.json#/$defs/SchemaPropSources"
          },
          "defaults": {
            "description": "What the schema props are when the app leaves them out, as the component defaults them.",
            "$ref": "control-kind-registration.json#/$defs/SchemaProps"
          },
          "parts": {
            "description": "A control exported under a namespace (Radix `Switch.Root`) or made of parts (Radix `Select.Root` / `Select.Item`, Mantine `Tabs` / `Tabs.Tab`): its `root`, which takes the callbacks, and, when the options are the items it renders, its `item`. The bound module keeps every other member of each namespace (`Select.Trigger`, `Tabs.List`).",
            "type": "object",
            "properties": {
              "root": {
                "$ref": "#/$defs/Tier2Part"
              },
              "item": {
                "$ref": "#/$defs/Tier2Part"
              }
            },
            "required": [
              "root"
            ],
            "additionalProperties": false
          }
        },
        "required": [
          "kind",
          "callbacks"
        ],
        "additionalProperties": false,
        "allOf": [
          {
            "if": {
              "properties": {
                "kind": {
                  "not": {
                    "enum": [
                      "button",
                      "dialog"
                    ]
                  }
                }
              }
            },
            "then": {
              "required": [
                "valueFrom",
                "controlled"
              ]
            }
          },
          {
            "if": {
              "required": [
                "parts"
              ],
              "properties": {
                "parts": {
                  "type": "object",
                  "required": [
                    "item"
                  ]
                }
              }
            },
            "then": {
              "not": {
                "required": [
                  "options"
                ]
              }
            }
          }
        ]
      }
    }
  } as ContractSchemaDocument,
  'room-catalog-data.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/room-catalog-data.json",
    "title": "RoomCatalogData",
    "description": "A room catalog as plain data (tier 3): what a room with its own editing model — a canvas, a chart, a timeline, a player — declares about everything a person can do in it, so the assistant's actions and knowledge are generated from the room's code. Every declaration, none of the functions: a room's package writes it as `agent-catalog.json` (named in `package.json` under `oui.agentCatalog`) so a build-time generator reads the catalog without loading React or the room's code; an app's own catalog is read through the app's Vite config.\n\n- **actions**: its operations, each carried out through the room's own reducer and commands, with a JSON schema for the input;\n- **fields**: its inspector's fields, each with its value's schema, unit, range, its animation where the room has a timeline, and which kinds of thing it applies to;\n- **commands**: its keymap, each command with its keys and what it does;\n- **observations**: what the host reports about the room's state, including the problems it has drawing it.\n\nA room derives each action's input from the schema its reducer already validates with (`z.toJSONSchema`) and re-checks input with the same schema before applying it.",
    "type": "object",
    "properties": {
      "room": {
        "description": "The room's id: the surface id its assistant surface is published under (`room:<id>`).",
        "type": "string",
        "minLength": 1
      },
      "title": {
        "type": "string",
        "minLength": 1
      },
      "description": {
        "description": "What the room is for, in one or two sentences.",
        "type": "string",
        "minLength": 1
      },
      "actions": {
        "type": "array",
        "items": {
          "$ref": "#/$defs/RoomActionData"
        }
      },
      "fields": {
        "type": "array",
        "items": {
          "$ref": "#/$defs/RoomFieldData"
        }
      },
      "commands": {
        "type": "array",
        "items": {
          "$ref": "#/$defs/RoomCommand"
        }
      },
      "observations": {
        "type": "array",
        "items": {
          "$ref": "#/$defs/RoomObservation"
        }
      },
      "problems": {
        "description": "The kinds of problem it reports, in its own vocabulary. Default: the generic `problems` schema.",
        "type": "array",
        "items": {
          "$ref": "#/$defs/RoomProblemKind"
        }
      },
      "recipes": {
        "description": "Tasks its tools carry out together, which only the room knows.",
        "type": "array",
        "items": {
          "$ref": "#/$defs/RoomRecipe"
        }
      }
    },
    "required": [
      "room",
      "title",
      "description",
      "actions",
      "fields",
      "commands",
      "observations"
    ],
    "additionalProperties": false,
    "$defs": {
      "RoomEntryInfo": {
        "description": "What every catalog entry says about itself. Knowledge is generated from these words alone.",
        "type": "object",
        "properties": {
          "id": {
            "description": "Stable, kebab-case, unique among the room's entries of its kind.",
            "type": "string",
            "minLength": 1
          },
          "title": {
            "description": "What the UI calls it: a button's label, a field's label, a command's name.",
            "type": "string"
          },
          "description": {
            "description": "What it does, in a sentence or two, in the room's own terms.",
            "type": "string"
          },
          "control": {
            "description": "Where a person does it: the tool, panel, button, key or gesture.",
            "type": "string"
          }
        },
        "required": [
          "id",
          "title",
          "description",
          "control"
        ]
      },
      "RoomActionData": {
        "description": "One operation of the room, without its `run`.",
        "type": "object",
        "allOf": [
          {
            "$ref": "#/$defs/RoomEntryInfo"
          },
          {
            "type": "object",
            "properties": {
              "kind": {
                "const": "action"
              },
              "input": {
                "description": "An object schema: a tool's input is one, never a union at its top level. Its property descriptions are the parameters' documentation.",
                "$ref": "json-schema.json"
              },
              "effect": {
                "description": "What it changes: the document (`edit`), the selection, the view, files, backend data, a job, a transaction.",
                "$ref": "action-effect.json"
              },
              "destructive": {
                "description": "It removes or replaces something the person made; running it needs the person's approval.",
                "type": "boolean"
              },
              "capability": {
                "description": "The capability it runs on, as the app's engine catalog (`models` in `oui.config.json`) names it, as a control's binding names it (`agent-binding.json`).",
                "type": "string",
                "minLength": 1
              },
              "task": {
                "description": "Which of that capability's engines' tasks it does, by the task's id. Needs `capability`.",
                "type": "string",
                "minLength": 1
              }
            },
            "required": [
              "kind",
              "input",
              "effect"
            ]
          }
        ],
        "unevaluatedProperties": false
      },
      "RoomSection": {
        "description": "Which inspector section a field is in, as the inspector titles it.",
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          },
          "title": {
            "type": "string"
          }
        },
        "required": [
          "id",
          "title"
        ],
        "additionalProperties": false
      },
      "RoomFieldAnimation": {
        "description": "A field's animation, in a room with a timeline. Animation is a capability, not a requirement.",
        "type": "object",
        "properties": {
          "keyframeable": {
            "description": "Set at the playhead, it is a keyframe there when the property is animated.",
            "type": "boolean"
          }
        },
        "required": [
          "keyframeable"
        ],
        "additionalProperties": false
      },
      "RoomFieldData": {
        "description": "One inspector field, without its `read` and `write`: what it shows for the selection, and what setting it does.",
        "type": "object",
        "allOf": [
          {
            "$ref": "#/$defs/RoomEntryInfo"
          },
          {
            "type": "object",
            "properties": {
              "kind": {
                "const": "field"
              },
              "section": {
                "$ref": "#/$defs/RoomSection"
              },
              "appliesTo": {
                "description": "The kinds of thing it applies to, in the room's vocabulary (`text`, `shape`, `artboard`…).",
                "type": "array",
                "items": {
                  "type": "string"
                }
              },
              "value": {
                "description": "The value's schema: its type, range (`minimum`/`maximum`), options (`enum`) and unit (`x-unit`).",
                "$ref": "json-schema.json"
              },
              "animation": {
                "description": "How it animates, in a room with a timeline. A room without one leaves it out.",
                "$ref": "#/$defs/RoomFieldAnimation"
              },
              "keyframeable": {
                "description": "Deprecated since oui-bindings 0.8: `animation: { keyframeable }`. Read for one minor.",
                "type": "boolean"
              }
            },
            "required": [
              "kind",
              "section",
              "appliesTo",
              "value"
            ]
          }
        ],
        "unevaluatedProperties": false
      },
      "RoomCommand": {
        "description": "One keymap command: what its key does.",
        "type": "object",
        "allOf": [
          {
            "$ref": "#/$defs/RoomEntryInfo"
          },
          {
            "type": "object",
            "properties": {
              "kind": {
                "const": "command"
              },
              "group": {
                "description": "The group the room lists it under: tools, objects, edit, view.",
                "type": "string"
              },
              "keys": {
                "description": "Its keys as a person reads them (`⇧⌘G`). Empty when it has none.",
                "type": "array",
                "items": {
                  "type": "string"
                }
              },
              "status": {
                "description": "`reserved`: its key is kept for a feature that is not built; it does nothing. Never offered.",
                "enum": [
                  "available",
                  "reserved"
                ]
              },
              "options": {
                "description": "Options the command takes beyond the selection (a nudge's direction).",
                "$ref": "json-schema.json"
              }
            },
            "required": [
              "kind",
              "group",
              "keys",
              "status"
            ]
          }
        ],
        "unevaluatedProperties": false
      },
      "RoomObservation": {
        "description": "Something the room reports about its state: the document, what is selected, or the problems it has drawing it. The host pushes the value; the catalog declares what it means.",
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1
          },
          "description": {
            "type": "string"
          },
          "schema": {
            "$ref": "json-schema.json"
          }
        },
        "required": [
          "id",
          "description",
          "schema"
        ],
        "additionalProperties": false
      },
      "RoomProblemKind": {
        "description": "One kind of problem a room or page reports, in its own vocabulary (`missing-font`, `order-rejected`): the kind, and what it means.",
        "type": "object",
        "properties": {
          "kind": {
            "type": "string",
            "minLength": 1
          },
          "description": {
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "kind",
          "description"
        ],
        "additionalProperties": false
      },
      "RoomRecipe": {
        "description": "A task the room's own tools carry out together, declared by the room because only it knows the task (animating a property, placing an order). The generator turns it into a knowledge recipe and ends it with reading what the room reports.\n\nIn `name`, `trigger` and each step, `{room}` is the room's title, and these name the tool that does a step, checked against the catalog when the knowledge is generated:\n- `{action:<id>}`: the action's tool;\n- `{command:<id>}`: the command, run with the `run-command` action;\n- `{field:<id>}`: the field, set with the `set-properties` action;\n- `{keyframeable}`: the ids of the fields that animate.",
        "type": "object",
        "properties": {
          "name": {
            "type": "string",
            "minLength": 1
          },
          "trigger": {
            "type": "string",
            "minLength": 1
          },
          "steps": {
            "type": "array",
            "items": {
              "type": "string"
            }
          }
        },
        "required": [
          "name",
          "trigger",
          "steps"
        ],
        "additionalProperties": false
      },
      "RoomProblem": {
        "description": "A problem a room or page has drawing or reading what the person is working on: a face it cannot load, text it therefore does not draw, an asset that failed, something an import could not reproduce. Reported in a `problems` observation, so an assistant sees what the person sees in the banners.",
        "type": "object",
        "properties": {
          "kind": {
            "description": "`missing-font`, `font-error`, `unsupported-import`, `asset-failed`, `access-required`…",
            "type": "string"
          },
          "message": {
            "description": "The room's own words for it, as its banner says it.",
            "type": "string"
          },
          "hides": {
            "description": "Ids of the things not drawn because of it.",
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "resolve": {
            "description": "How the person resolves it in the room: an action of this catalog, and the choices it offers.",
            "type": "object",
            "properties": {
              "action": {
                "type": "string"
              },
              "choices": {
                "type": "array",
                "items": {
                  "type": "object",
                  "additionalProperties": true
                }
              }
            },
            "required": [
              "action"
            ],
            "additionalProperties": false
          },
          "detail": {
            "description": "Anything else that names the problem precisely (the face, the element).",
            "type": "object",
            "additionalProperties": true
          }
        },
        "required": [
          "kind",
          "message"
        ],
        "additionalProperties": false
      },
      "RoomChangedRow": {
        "description": "One row an action changed: which list it is in, what addresses it, and everything about it now.",
        "type": "object",
        "properties": {
          "list": {
            "description": "The list it is a row of: `<observation id>/<list property>`, or `<observation id>` when the observation itself is the list.",
            "type": "string",
            "minLength": 1
          },
          "ref": {
            "type": "string",
            "minLength": 1
          },
          "detail": {
            "description": "Everything about the row now, as `inspect` returns it. Left out when the row was removed, and when an edit changed more rows than a result reports in full: `inspect` reads those.",
            "type": "object",
            "additionalProperties": true
          },
          "removed": {
            "description": "The edit removed the row: nothing addresses it any more.",
            "type": "boolean"
          }
        },
        "required": [
          "list",
          "ref"
        ],
        "additionalProperties": false
      },
      "RoomResult": {
        "description": "What running a catalog entry or a bound control did: its data, or why it could not be done, in words a person would read. `pending` says the work outlives the call: a job was started and is done only when its completion arrives (an action whose effect is `job` or `transaction`). Every binding's `run` returns what the consumer's callback returned, so a handler's `{ ok, pending: { jobId } }` reaches the runtime.",
        "oneOf": [
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              },
              "data": {
                "type": "object",
                "additionalProperties": true
              },
              "pending": {
                "type": "object",
                "properties": {
                  "jobId": {
                    "type": "string"
                  }
                },
                "required": [
                  "jobId"
                ],
                "additionalProperties": false
              },
              "changed": {
                "description": "The rows it changed, added or removed, each as its list's reader reports it now: what the assistant checks its edit against, and the rows the page state keeps whole.",
                "type": "array",
                "items": {
                  "$ref": "#/$defs/RoomChangedRow"
                }
              }
            },
            "required": [
              "ok"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": false
              },
              "code": {
                "type": "string"
              },
              "message": {
                "type": "string"
              }
            },
            "required": [
              "ok",
              "code",
              "message"
            ],
            "additionalProperties": false
          }
        ]
      },
      "AgentCatalogManifestEntry": {
        "description": "Where a room package names its catalog, under `oui.agentCatalog` in its `package.json` (`closure.agentCatalog` is read during the transition). `hosts` are the exported components that mount the room (and register it); a page that renders one has the room's surface.\n\n```json\n\"oui\": { \"agentCatalog\": { \"path\": \"./dist/agent-catalog.json\", \"hosts\": [\"VectorStudioRoom\"] } }\n```",
        "type": "object",
        "properties": {
          "path": {
            "type": "string",
            "minLength": 1
          },
          "hosts": {
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            },
            "minItems": 1,
            "$comment": "ts: string[]"
          }
        },
        "required": [
          "path",
          "hosts"
        ],
        "additionalProperties": false
      }
    }
  } as ContractSchemaDocument,
  'oui-manifest.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/oui-manifest.json",
    "title": "OuiManifest",
    "description": "What the generator emits for each build (`oui-manifest.json`): every surface, action and observation the build's UI offers. The runtime (`connectBindings`) offers the intersection of the manifest and the handlers mounted right now, so an action the build declares is a tool only while its control, or its room, is on screen. CI regenerates it and diffs it (`oui generate --check`).",
    "type": "object",
    "properties": {
      "version": {
        "description": "The contract major (`MANIFEST_VERSION`). A breaking change to any of these schemas bumps it.",
        "const": 1
      },
      "buildId": {
        "description": "A hash of everything else in the manifest and the knowledge: the build's identity to the assistant.",
        "type": "string",
        "minLength": 1
      },
      "surfaces": {
        "type": "array",
        "items": {
          "$ref": "#/$defs/ManifestSurface"
        }
      }
    },
    "required": [
      "version",
      "buildId",
      "surfaces"
    ],
    "additionalProperties": false,
    "$defs": {
      "RouteGates": {
        "description": "The gates around each gated route of a page, by route: the values of the `routeGates` props the route's element and its parent routes' elements are wrapped in, outermost first (`{ \"/dashboard/campaigns\": [\"campaigns\"] }`). A route is open to a session when the host allows every one of its gates (`allows`), and a route not listed has none; a page is open when any of its routes is. The host's predicate is given each value as written.",
        "type": "object",
        "propertyNames": {
          "minLength": 1
        },
        "additionalProperties": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          },
          "minItems": 1
        }
      },
      "ReachStep": {
        "description": "One step of the way a person reaches a capability.",
        "oneOf": [
          {
            "description": "Go to the page. `nav` is where the sidebar lists it.",
            "type": "object",
            "properties": {
              "kind": {
                "const": "route"
              },
              "path": {
                "type": "string"
              },
              "title": {
                "type": "string"
              },
              "nav": {
                "type": "string"
              }
            },
            "required": [
              "kind",
              "path",
              "title"
            ],
            "additionalProperties": false
          },
          {
            "description": "Select a tab: the tab set's binding (its tool) and the tab's value.",
            "type": "object",
            "properties": {
              "kind": {
                "const": "tab"
              },
              "binding": {
                "type": "string"
              },
              "value": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "number"
                  }
                ]
              },
              "title": {
                "type": "string"
              }
            },
            "required": [
              "kind",
              "binding",
              "value",
              "title"
            ],
            "additionalProperties": false
          },
          {
            "description": "Open a dialog, drawer or popover, with one of the controls that open it.",
            "type": "object",
            "properties": {
              "kind": {
                "const": "dialog"
              },
              "binding": {
                "type": "string"
              },
              "title": {
                "type": "string"
              },
              "openedBy": {
                "type": "array",
                "items": {
                  "type": "string"
                }
              }
            },
            "required": [
              "kind",
              "title",
              "openedBy"
            ],
            "additionalProperties": false
          },
          {
            "description": "Show a part of the page that appears once a control sets its state (a detail panel opened by choosing a row).",
            "type": "object",
            "properties": {
              "kind": {
                "const": "panel"
              },
              "title": {
                "type": "string"
              },
              "openedBy": {
                "type": "array",
                "items": {
                  "type": "string"
                }
              }
            },
            "required": [
              "kind",
              "title",
              "openedBy"
            ],
            "additionalProperties": false
          },
          {
            "description": "Open a menu or toolbar the control is an entry of.",
            "type": "object",
            "properties": {
              "kind": {
                "const": "menu"
              },
              "title": {
                "type": "string"
              }
            },
            "required": [
              "kind",
              "title"
            ],
            "additionalProperties": false
          },
          {
            "description": "A room's own place for it: its tool, panel, section, key or gesture, as the room says.",
            "type": "object",
            "properties": {
              "kind": {
                "const": "room"
              },
              "room": {
                "type": "string"
              },
              "where": {
                "type": "string"
              },
              "selection": {
                "type": "array",
                "items": {
                  "type": "string"
                }
              }
            },
            "required": [
              "kind",
              "room",
              "where"
            ],
            "additionalProperties": false
          }
        ]
      },
      "ManifestActionSource": {
        "description": "Where an action comes from: a bound control, a room's catalog entry, or the generated navigation.",
        "enum": [
          "control",
          "room-action",
          "navigation"
        ]
      },
      "ManifestAction": {
        "description": "One action a surface offers: one tool.",
        "type": "object",
        "properties": {
          "name": {
            "description": "The tool name: unique across the build.",
            "type": "string",
            "pattern": "^[a-z0-9_]{1,64}$"
          },
          "id": {
            "description": "The binding id, or `<room>/<kind>/<entry>` for a room's.",
            "type": "string",
            "minLength": 1
          },
          "source": {
            "$ref": "#/$defs/ManifestActionSource"
          },
          "control": {
            "description": "The control kind, for a control: a built-in one, or one its design system registers.",
            "$ref": "control-kind-registration.json#/$defs/AnyControlKind"
          },
          "title": {
            "type": "string"
          },
          "description": {
            "type": "string"
          },
          "input": {
            "description": "The tool's input: one object schema, never a union at its top level.",
            "$ref": "json-schema.json"
          },
          "effect": {
            "description": "What running it does. A `job` or `transaction` settles on its outcome (`JobSettlement`); a `transaction`, or a destructive `write`, runs only on the person's approval of the exact call.",
            "$ref": "action-effect.json"
          },
          "rowEffects": {
            "description": "An itemized action whose rows do different things: each row kind (its key after its last `:`) to its effect, as the binding declares it (`agent-binding.json`).",
            "type": "object",
            "additionalProperties": {
              "$ref": "action-effect.json"
            }
          },
          "destructive": {
            "type": "boolean"
          },
          "confirm": {
            "description": "It changes what the person is working in (account, project, role): the assistant asks first.",
            "type": "boolean"
          },
          "itemized": {
            "description": "One of a list's rows: the action takes the row as `item`.",
            "type": "boolean"
          },
          "itemType": {
            "description": "The kind of item it acts on, as the app declares it: the nearest `AgentEntity` around it (a row's, or one a whole page is wrapped in), else the named type of the rows of the nearest list it is rendered in, when that type has an `id` and is not named as an option or a choice; or, in a dialog or panel only controls on items of one kind open, that kind. Absent when nothing declares one. The app-wide search says it with each result, so an assistant never takes an action on one kind of item for a way to change another.",
            "type": "string",
            "minLength": 1
          },
          "capability": {
            "description": "The capability it runs on, as its binding or room catalog declares it (`agent-binding.json`): the knowledge's `engines` say what that capability's engines do.",
            "type": "string",
            "minLength": 1
          },
          "task": {
            "description": "Which of the capability's engines' tasks it does, as declared.",
            "type": "string",
            "minLength": 1
          },
          "parameter": {
            "description": "The engine setting a field sets, as its binding declares it: its input carries the setting's range, unit, options and default from the catalog.",
            "type": "string",
            "minLength": 1
          },
          "reach": {
            "description": "How a person gets to it, from the page.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/ReachStep"
            }
          },
          "declaredIn": {
            "description": "The source file that declares it, relative to the app.",
            "type": "string"
          }
        },
        "required": [
          "name",
          "id",
          "source",
          "title",
          "description",
          "input",
          "reach"
        ],
        "additionalProperties": false
      },
      "ManifestObservation": {
        "description": "One observation a surface reports: its id, what it means, and its value's schema.",
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1
          },
          "description": {
            "type": "string"
          },
          "schema": {
            "$ref": "json-schema.json"
          }
        },
        "required": [
          "id",
          "description",
          "schema"
        ],
        "additionalProperties": false
      },
      "ManifestSurfaceKind": {
        "description": "A page, a room on a page, a component shared by pages, the app's frame around the pages (`shell`, from `oui.config.json`'s `shell` entries), or the app's pages themselves: going to one by address (`navigation`).",
        "enum": [
          "page",
          "room",
          "shared",
          "shell",
          "navigation"
        ]
      },
      "ManifestDisplay": {
        "description": "One display a page shows: what reports its facts under the page state's `shown`.",
        "type": "object",
        "properties": {
          "id": {
            "description": "Its binding id: the `id` of its entries in `shown`.",
            "type": "string",
            "minLength": 1
          },
          "title": {
            "description": "Its heading, as the build reads it.",
            "type": "string"
          },
          "description": {
            "description": "What it shows, from its binding.",
            "type": "string"
          },
          "labels": {
            "description": "The labels of its facts the build can read.",
            "type": "array",
            "items": {
              "type": "string"
            }
          }
        },
        "required": [
          "id",
          "title",
          "description",
          "labels"
        ],
        "additionalProperties": false
      },
      "ManifestSurface": {
        "description": "One surface: what it offers, where it can be mounted, and what it reports.",
        "type": "object",
        "properties": {
          "id": {
            "description": "`page:VoicesPage`, `room:vector-studio`, `shared:MoveToProjectModal`, `shell:StudioShell`, `app:navigation`.",
            "type": "string",
            "pattern": "^(page|room|shared|shell|app):.+$"
          },
          "kind": {
            "$ref": "#/$defs/ManifestSurfaceKind"
          },
          "title": {
            "type": "string"
          },
          "description": {
            "type": "string"
          },
          "routes": {
            "description": "The route patterns where it can be mounted.",
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "actions": {
            "type": "array",
            "items": {
              "$ref": "#/$defs/ManifestAction"
            }
          },
          "observations": {
            "type": "array",
            "items": {
              "$ref": "#/$defs/ManifestObservation"
            }
          },
          "displays": {
            "description": "What a page or shell shows that is not a control (`useAgentFacts`): each display it renders, by binding id, whose facts its state reports under `shown`. Absent when it renders none, and in a manifest generated before 0.10.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/ManifestDisplay"
            }
          },
          "gates": {
            "description": "A page's gated routes, each with its gates (`routeGates` in `oui.config.json`). Absent when none of its routes is gated.",
            "$ref": "#/$defs/RouteGates"
          },
          "itemType": {
            "description": "For a page whose address opens one item: that item's kind, as the app declares it (the one `AgentEntity` type the page renders outside any list, else the one kind the rows whose controls go to the page declare). Its actions act on that item unless they say another. Absent when nothing declares one.",
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "id",
          "kind",
          "title",
          "description",
          "routes",
          "actions",
          "observations"
        ],
        "additionalProperties": false
      }
    }
  } as ContractSchemaDocument,
  'generated-knowledge.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/generated-knowledge.json",
    "title": "GeneratedKnowledge",
    "description": "The knowledge the generator emits with the manifest (`oui-knowledge.json`), from the same declarations: the map of the app, every page in full with its relationships and recipes, and the app's frame. No word of it is written by hand. Each turn carries the part for the page the person is on (`resolveKnowledge`): the map, the frame parts around that page, the page in full, and one paragraph for each adjacent page.",
    "type": "object",
    "properties": {
      "version": {
        "description": "The contract major (`MANIFEST_VERSION`).",
        "const": 1
      },
      "buildId": {
        "description": "The manifest's build id: the two are one build.",
        "type": "string",
        "minLength": 1
      },
      "overview": {
        "description": "The app's map: every page and room, how to reach it (its sidebar group, or the page and the controls that lead to it), and what it offers, as capability groups from its bound actions and its rooms' menus. Fitted to the config's mapChars, and the same for every page of a build, so the assistant always has it.",
        "$ref": "#/$defs/KnowledgeEntry"
      },
      "map": {
        "description": "The app's map line by line, present only when a route of the build is gated (`routeGates`): `overview.content` is these lines with every page shown. A tab given what the session may see (`allows`) renders them without the pages it may not (`appMapContent`), so the map names only pages the person can open. The generator places a page under another only when that page is open whenever this one is, so no line is left under a page that is gone.",
        "type": "array",
        "items": {
          "$ref": "#/$defs/AppMapLine"
        }
      },
      "pages": {
        "type": "array",
        "items": {
          "$ref": "#/$defs/PageKnowledge"
        }
      },
      "frames": {
        "description": "The app's frame around the pages (`shell` surfaces), each part with the route patterns it frames.",
        "type": "array",
        "items": {
          "$ref": "#/$defs/PageKnowledge"
        }
      },
      "engines": {
        "description": "The engines the app's features run on, a feature each, from the app's engine catalog (`models`): present only when the config names one. Not part of any page's knowledge: a page names the features it uses (`PageKnowledge.engines`), its turn carries each one's summary, and the whole of one is read by its name with `oui.guide` or found with `oui.find`.",
        "type": "array",
        "items": {
          "$ref": "#/$defs/EngineKnowledge"
        }
      }
    },
    "required": [
      "version",
      "buildId",
      "overview",
      "pages"
    ],
    "additionalProperties": false,
    "$defs": {
      "KnowledgeEntry": {
        "description": "One block of knowledge, as the assistant's prompt shows it.",
        "type": "object",
        "properties": {
          "title": {
            "type": "string"
          },
          "content": {
            "type": "string"
          }
        },
        "required": [
          "title",
          "content"
        ],
        "additionalProperties": false
      },
      "AppMapLine": {
        "description": "One line of the app's map.",
        "oneOf": [
          {
            "description": "A line shown whatever the session may see: the map's opening, what is on every page (the app's frame), how to go to a page.",
            "type": "object",
            "properties": {
              "kind": {
                "const": "text"
              },
              "text": {
                "type": "string"
              }
            },
            "required": [
              "kind",
              "text"
            ],
            "additionalProperties": false
          },
          {
            "description": "A heading over the page lines that follow it (a sidebar group, the pages opened by address): shown when one of them is.",
            "type": "object",
            "properties": {
              "kind": {
                "const": "heading"
              },
              "text": {
                "type": "string"
              }
            },
            "required": [
              "kind",
              "text"
            ],
            "additionalProperties": false
          },
          {
            "description": "One page's line: its depth in two spaces each, then `- <title> <route>`, then ` (from <from>)` when it has one, then `: <says>` and ` <offers>` when it says what it is for, else `: <offers>` when it offers something. Shown when its page is open to the session, naming the first of the page's open routes when `route` is not open.",
            "type": "object",
            "properties": {
              "kind": {
                "const": "page"
              },
              "surface": {
                "description": "The page surface it names.",
                "type": "string"
              },
              "depth": {
                "description": "How far it is indented: one more than the page that opens it.",
                "type": "integer",
                "minimum": 0
              },
              "title": {
                "type": "string"
              },
              "route": {
                "description": "The route it names: its page's first.",
                "type": "string"
              },
              "from": {
                "description": "The control on the page above it that opens it.",
                "type": "string"
              },
              "says": {
                "description": "What the page tells the assistant it is for, apart from what the screen shows (its component's `@agentDescription`): its first sentence. Only on the page's own line, so a session that may not see the page is never told it.",
                "type": "string"
              },
              "offers": {
                "description": "What it offers, as the map was fitted to `mapChars`.",
                "type": "string"
              }
            },
            "required": [
              "kind",
              "surface",
              "depth",
              "title",
              "route"
            ],
            "additionalProperties": false
          },
          {
            "description": "The line of a frame around some of the pages (a layout route's element, or a `shell` entry given its routes): `Around <where> (<title>)`, then `: <says>` and ` <offers>` when it says what it is for, else `: <offers>` when it offers something. `<where>` is its routes when it frames three or fewer, else how many pages it frames and the sections they are under, those with the most pages first (`37 pages (/settings, /reports, /people, …)`): each framed page has its own line, so the map does not list them twice. Shown with only the routes open to the session, and left out when none is.",
            "type": "object",
            "properties": {
              "kind": {
                "const": "frame"
              },
              "surface": {
                "description": "The frame's `shell:` surface.",
                "type": "string"
              },
              "title": {
                "description": "The frame's title: its component's `@agentTitle`, else its header's title, else its component's name.",
                "type": "string"
              },
              "routes": {
                "description": "Every route it frames.",
                "type": "array",
                "items": {
                  "type": "string"
                },
                "minItems": 1
              },
              "says": {
                "description": "What the frame tells the assistant it is for (its component's `@agentDescription`): its first sentence.",
                "type": "string"
              },
              "offers": {
                "description": "What it offers, as the map was fitted to `mapChars`.",
                "type": "string"
              }
            },
            "required": [
              "kind",
              "surface",
              "title",
              "routes"
            ],
            "additionalProperties": false
          }
        ]
      },
      "KnowledgeRecipe": {
        "description": "A task recipe the UI implies, as the assistant's prompt shows a workflow.",
        "type": "object",
        "properties": {
          "name": {
            "type": "string"
          },
          "trigger": {
            "type": "string"
          },
          "steps": {
            "type": "array",
            "items": {
              "type": "string"
            }
          }
        },
        "required": [
          "name",
          "trigger",
          "steps"
        ],
        "additionalProperties": false
      },
      "EngineKnowledge": {
        "description": "What one feature's engines can do: a paragraph for any page that uses it, everything about each of its variants, and where in the app it is used.",
        "type": "object",
        "properties": {
          "title": {
            "description": "The feature's name (`Engine.feature`): how a page, `oui.guide` and `oui.find` name it.",
            "type": "string",
            "minLength": 1
          },
          "capabilities": {
            "description": "The capabilities its engines run, as controls and room actions declare them.",
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "variants": {
            "description": "Its variants' names, when it has more than one.",
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "summary": {
            "description": "One paragraph: what it does and its tasks, carried on every page that uses it.",
            "$ref": "#/$defs/KnowledgeEntry"
          },
          "detail": {
            "description": "Each variant in full: what it does, each task with the inputs it takes and its limits, each input, each setting with its range, the limits, and how to write its prompt.",
            "$ref": "#/$defs/KnowledgeEntry"
          },
          "directing": {
            "description": "How to direct it for its best result: its engines' prompting rules, each said once, under the variants it holds for. A page that runs on the feature carries the rules of the variants it uses, whole. Absent when no engine has any.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/EngineDirecting"
            }
          },
          "tasks": {
            "description": "Its variants' tasks, once each by capability and id, in their words: what the app-wide search joins to a control that declares one, and finds the feature by.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/EngineTaskWords"
            }
          },
          "inputs": {
            "description": "What its variants take, once each by label: what the app-wide search says a feature takes, and finds it by.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/EngineInputWords"
            }
          },
          "usedBy": {
            "description": "Every control and room action that runs on it, on every page it is on.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/EngineUse"
            }
          }
        },
        "required": [
          "title",
          "capabilities",
          "summary",
          "detail",
          "tasks",
          "inputs",
          "usedBy"
        ],
        "additionalProperties": false
      },
      "EngineDirecting": {
        "description": "Rules for directing a feature that hold for the same variants.",
        "type": "object",
        "properties": {
          "variants": {
            "description": "The variants they hold for, when the feature has more than one.",
            "type": "array",
            "items": {
              "type": "string"
            },
            "minItems": 1
          },
          "rules": {
            "description": "The rules, one each, in the catalog's words.",
            "type": "array",
            "items": {
              "type": "string"
            },
            "minItems": 1
          }
        },
        "required": [
          "rules"
        ],
        "additionalProperties": false
      },
      "EngineTaskWords": {
        "description": "One task of a feature's engines, as the search reads it.",
        "type": "object",
        "properties": {
          "capability": {
            "type": "string"
          },
          "id": {
            "type": "string"
          },
          "label": {
            "type": "string"
          },
          "description": {
            "type": "string"
          },
          "takes": {
            "description": "What the task takes, when it says: each input's label, \"(required)\" when it must be given, and how many it takes at most. A control that does the task is found with it, and its result says it.",
            "type": "array",
            "items": {
              "type": "string"
            }
          }
        },
        "required": [
          "capability",
          "id",
          "label",
          "description"
        ],
        "additionalProperties": false
      },
      "EngineInputWords": {
        "description": "One thing a feature's engines take, as the search reads it and a result says it.",
        "type": "object",
        "properties": {
          "label": {
            "type": "string"
          },
          "kind": {
            "$ref": "engine-catalog.json#/$defs/EngineInputKind"
          },
          "maxCount": {
            "type": "integer",
            "minimum": 1
          },
          "description": {
            "type": "string"
          }
        },
        "required": [
          "label",
          "kind",
          "description"
        ],
        "additionalProperties": false
      },
      "EngineUse": {
        "description": "One control or room action that runs on a feature's engine, where a person finds it.",
        "type": "object",
        "properties": {
          "surface": {
            "description": "The page (or frame) surface it is on.",
            "type": "string"
          },
          "page": {
            "description": "That page's title.",
            "type": "string"
          },
          "route": {
            "description": "That page's first route.",
            "type": "string"
          },
          "tool": {
            "description": "The action's tool name.",
            "type": "string"
          },
          "title": {
            "description": "The action's title.",
            "type": "string"
          },
          "where": {
            "description": "Where on the page a person finds it: its room, tab, dialog or menu path, in words; empty when it is on the page itself.",
            "type": "string"
          },
          "task": {
            "description": "The task it does, by the task's label, when it declares one.",
            "type": "string"
          },
          "variants": {
            "description": "The feature's variants that can run it, when that is not all of them.",
            "type": "array",
            "items": {
              "type": "string"
            },
            "minItems": 1
          }
        },
        "required": [
          "surface",
          "page",
          "route",
          "tool",
          "title",
          "where"
        ],
        "additionalProperties": false
      },
      "PageKnowledge": {
        "description": "What the assistant knows of one page, or one part of the app's frame.",
        "type": "object",
        "properties": {
          "surface": {
            "description": "The page surface this describes.",
            "type": "string"
          },
          "routes": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "summary": {
            "description": "One paragraph: what the page is for, for when the user is elsewhere.",
            "$ref": "#/$defs/KnowledgeEntry"
          },
          "detail": {
            "description": "Everything the page and its rooms offer, where each thing is, and its parameters.",
            "$ref": "#/$defs/KnowledgeEntry"
          },
          "relationships": {
            "description": "Relationships derived from types: which fields apply to what, which animate, what leads where.",
            "anyOf": [
              {
                "$ref": "#/$defs/KnowledgeEntry"
              },
              {
                "type": "null"
              }
            ]
          },
          "recipes": {
            "type": "array",
            "items": {
              "$ref": "#/$defs/KnowledgeRecipe"
            }
          },
          "adjacent": {
            "description": "Page surfaces this page leads to or is reached from.",
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "gates": {
            "description": "Its gated routes, each with its gates, as its manifest surface has them. Absent when none of its routes is gated.",
            "$ref": "oui-manifest.json#/$defs/RouteGates"
          },
          "engines": {
            "description": "The features whose engines its controls and rooms run on, by title (`EngineKnowledge.title`). Absent when it uses none.",
            "type": "array",
            "items": {
              "type": "string"
            }
          }
        },
        "required": [
          "surface",
          "routes",
          "summary",
          "detail",
          "relationships",
          "recipes",
          "adjacent"
        ],
        "additionalProperties": false
      }
    }
  } as ContractSchemaDocument,
  'engine-catalog.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/engine-catalog.json",
    "title": "EngineCatalog",
    "description": "The engines an app's features run on (the models behind its generators, editors and voices), as the app's own build emits them from where they are declared, named in `oui.config.json` under `models`. The generator joins each engine to the controls and room actions that declare its `capability` (and `task`), and emits what each engine can do, its inputs, settings, limits and prompting rules, as the knowledge's `engines`, so the assistant can answer what any feature can do anywhere in the app and find where it is used. Every word here is the app's customer words: an engine's `id` is a stable key the knowledge never shows. An engine whose `availability` is `unavailable` is left out of the knowledge, and so are its controls' notes.",
    "type": "object",
    "properties": {
      "engines": {
        "type": "array",
        "items": {
          "$ref": "#/$defs/Engine"
        }
      }
    },
    "required": [
      "engines"
    ],
    "additionalProperties": false,
    "$defs": {
      "Engine": {
        "description": "One engine, one variant of a feature: what it does, the tasks it does, what it takes, and the settings and limits it has.",
        "type": "object",
        "properties": {
          "id": {
            "description": "A stable key, unique in the catalog. Never shown: the knowledge names an engine by its feature and variant.",
            "type": "string",
            "minLength": 1
          },
          "capability": {
            "description": "What controls and room actions name to say they run on it (their `capability`). Several engines may share one: a control naming it runs on whichever the person or the app chooses, and the knowledge says each.",
            "type": "string",
            "minLength": 1
          },
          "feature": {
            "description": "The feature's name as people see it (\"Studio Imaging\"): engines that share it are one entry of the knowledge, a section each.",
            "type": "string",
            "minLength": 1
          },
          "variant": {
            "description": "This variant's name within the feature (\"Fast\", \"Expressive\"), when the feature has more than one.",
            "type": "string",
            "minLength": 1
          },
          "description": {
            "description": "What it does, in customer words: one paragraph naming every task.",
            "type": "string",
            "minLength": 1
          },
          "tasks": {
            "description": "The tasks it does, each one way of using it. Empty when it does one thing, said by `description`.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/EngineTask"
            }
          },
          "inputs": {
            "description": "Everything it takes besides its settings: the prompt, pictures, a mask, a recording.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/EngineInput"
            }
          },
          "parameters": {
            "description": "Its settings, each with its range or options.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/EngineParameter"
            }
          },
          "limits": {
            "description": "Limits on what it makes or takes, whatever the task: an output area, a length.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/EngineLimit"
            }
          },
          "prompting": {
            "description": "How to write its prompt, a rule each, as its makers document it.",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            }
          },
          "availability": {
            "description": "Whether people can use it: `general` (the default), `limited` (say `availabilityNote`), or `unavailable` (left out of the knowledge).",
            "enum": [
              "general",
              "limited",
              "unavailable"
            ]
          },
          "availabilityNote": {
            "description": "Who can use it, or when, for a `limited` engine.",
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "id",
          "capability",
          "feature",
          "description",
          "tasks",
          "inputs",
          "parameters"
        ],
        "additionalProperties": false
      },
      "EngineTask": {
        "description": "One task an engine does: its own words, which inputs it takes and which settings apply.",
        "type": "object",
        "properties": {
          "id": {
            "description": "What a control or room action names as its `task`; unique among the engine's tasks.",
            "type": "string",
            "minLength": 1
          },
          "label": {
            "description": "What people call it (\"Edit by instruction\").",
            "type": "string",
            "minLength": 1
          },
          "description": {
            "description": "What it does, in a sentence or two.",
            "type": "string",
            "minLength": 1
          },
          "inputs": {
            "description": "Which of the engine's inputs it takes, by id: each `required`, `optional` or `refused`. An input it does not name is optional.",
            "type": "object",
            "additionalProperties": {
              "enum": [
                "required",
                "optional",
                "refused"
              ]
            }
          },
          "parameters": {
            "description": "Which of the engine's settings apply, by id. Absent: all of them.",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            }
          },
          "limits": {
            "description": "Limits of this task only (\"Output area: at most 1,048,576 pixels with two or more references\").",
            "type": "array",
            "items": {
              "$ref": "#/$defs/EngineLimit"
            }
          }
        },
        "required": [
          "id",
          "label",
          "description"
        ],
        "additionalProperties": false
      },
      "EngineInput": {
        "description": "One thing an engine takes: what it is, what kind of thing gives it, and how many.",
        "type": "object",
        "properties": {
          "id": {
            "description": "Unique among the engine's inputs.",
            "type": "string",
            "minLength": 1
          },
          "label": {
            "description": "What people call it (\"Reference pictures\").",
            "type": "string",
            "minLength": 1
          },
          "kind": {
            "$ref": "#/$defs/EngineInputKind"
          },
          "maxCount": {
            "description": "How many it takes at most; absent for one.",
            "type": "integer",
            "minimum": 1
          },
          "description": {
            "description": "What it does to the result, and what makes a good one.",
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "id",
          "label",
          "kind",
          "description"
        ],
        "additionalProperties": false
      },
      "EngineInputKind": {
        "description": "What gives an input: words, a picture, a mask, a recording, a video or another file.",
        "enum": [
          "text",
          "picture",
          "mask",
          "audio",
          "video",
          "file"
        ]
      },
      "EngineParameter": {
        "description": "One setting of an engine: its type, its range or options, its default and what it changes.",
        "type": "object",
        "properties": {
          "id": {
            "description": "Unique among the engine's settings.",
            "type": "string",
            "minLength": 1
          },
          "label": {
            "description": "What people call it (\"Seed\").",
            "type": "string",
            "minLength": 1
          },
          "type": {
            "description": "Its value's type: a choice among `options` is a `string` with options.",
            "enum": [
              "integer",
              "number",
              "boolean",
              "string"
            ]
          },
          "range": {
            "$ref": "#/$defs/EngineRange"
          },
          "unit": {
            "description": "The unit of its value (\"seconds\", \"pixels\").",
            "type": "string",
            "minLength": 1
          },
          "options": {
            "description": "The values it takes, when it is a choice.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/EngineOption"
            },
            "minItems": 1
          },
          "default": {
            "description": "What it is when nothing sets it.",
            "anyOf": [
              {
                "type": "number"
              },
              {
                "type": "string"
              },
              {
                "type": "boolean"
              }
            ]
          },
          "description": {
            "description": "What it changes in the result.",
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "id",
          "label",
          "type",
          "description"
        ],
        "additionalProperties": false
      },
      "EngineRange": {
        "description": "The values a number takes: from `min` to `max`, in steps of `step`.",
        "type": "object",
        "properties": {
          "min": {
            "type": "number"
          },
          "max": {
            "type": "number"
          },
          "step": {
            "type": "number",
            "exclusiveMinimum": 0
          }
        },
        "additionalProperties": false
      },
      "EngineOption": {
        "description": "One value a choice takes.",
        "type": "object",
        "properties": {
          "value": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "number"
              },
              {
                "type": "boolean"
              }
            ]
          },
          "label": {
            "description": "What people call it; the value when absent.",
            "type": "string",
            "minLength": 1
          },
          "description": {
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "value"
        ],
        "additionalProperties": false
      },
      "EngineLimit": {
        "description": "One limit: what it bounds, and its least, its most, or both (the generator refuses one with neither).",
        "type": "object",
        "properties": {
          "label": {
            "description": "What it bounds (\"Output area\").",
            "type": "string",
            "minLength": 1
          },
          "min": {
            "type": "number"
          },
          "max": {
            "type": "number"
          },
          "unit": {
            "description": "Its unit (\"pixels\", \"seconds\").",
            "type": "string",
            "minLength": 1
          },
          "when": {
            "description": "When it applies, if not always (\"with two or more references\").",
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "label"
        ],
        "additionalProperties": false
      }
    }
  } as ContractSchemaDocument,
  'oui-config.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/oui-config.json",
    "title": "OuiConfigFile",
    "description": "`oui.config.json` at the app's root: where the app keeps its routes, navigation and output, which design systems and mappings its controls come from, where its API is described, which of its pages are not yet bound, and which the assistant is never on. Paths are relative to the file. It is required and explicit: nothing an app depends on has a default, so a misconfigured app fails here, naming the setting, instead of generating an assistant that can do nothing. A setting the generator does not know is an error.",
    "type": "object",
    "properties": {
      "$schema": {
        "description": "This schema's URL, for editors.",
        "type": "string"
      },
      "$comment": {
        "type": "string"
      },
      "tsconfig": {
        "description": "The tsconfig the app's source compiles with.",
        "type": "string",
        "minLength": 1,
        "pattern": "\\S"
      },
      "routes": {
        "description": "The file whose routes decide where the app can go: `<Route>` elements (nested paths are joined to their parent, `index` routes kept, `React.lazy` followed) or a data router (`createBrowserRouter([...])`).",
        "type": "string",
        "minLength": 1,
        "pattern": "\\S"
      },
      "routeWrappers": {
        "description": "Components a route's element is wrapped in that are never the page (`Suspense`, `ErrorBoundary`). Default none.",
        "type": "array",
        "items": {
          "type": "string",
          "minLength": 1,
          "pattern": "\\S"
        }
      },
      "routeGates": {
        "description": "Route wrappers that open their page only to some sessions (a brand's features, an audience), each with the prop whose value names the gate: `{ \"FeatureRoute\": \"feature\" }` reads `<FeatureRoute feature=\"campaigns\">` as the gate `campaigns`. Each must also be in `routeWrappers`. Every route records the gates its element and its parent routes' elements are wrapped in, outermost first, on its page's surface and knowledge (`gates`), and the knowledge carries the app's map line by line (`map`), so a tab given what the session may see (`allows`) leaves the other pages out of the map, the app-wide search, the page guide and the pages the assistant goes to. A gate's value must be readable at build time: a literal, or a constant. Default none: a build that names none generates exactly what it did before.",
        "type": "object",
        "propertyNames": {
          "minLength": 1,
          "pattern": "\\S"
        },
        "additionalProperties": {
          "type": "string",
          "minLength": 1,
          "pattern": "\\S"
        }
      },
      "nav": {
        "description": "Files holding the navigation entries (`{ label, route, group }` object literals). Default none.",
        "type": "array",
        "items": {
          "type": "string",
          "minLength": 1,
          "pattern": "\\S"
        }
      },
      "out": {
        "description": "Where generated output goes.",
        "type": "string",
        "minLength": 1,
        "pattern": "\\S"
      },
      "designSystem": {
        "description": "Design-system packages whose controls carry bindings (tier 1). Each must resolve from the app and name its control table in its `package.json` (`oui.agentControls`). `[]`: every control is tier 2 or in a room.",
        "type": "array",
        "items": {
          "type": "string",
          "minLength": 1,
          "pattern": "\\S"
        }
      },
      "mappings": {
        "description": "Tier 2 mappings (`tier2-mapping.json`), one per third-party design system the app does not own, by path. `oui generate` emits a bound module per mapping into `<out>/bound/` (named after the package: `@mantine/core` → `mantine-core.ts`, with its control table beside it), and reads every use of a bound control as it reads a tier 1 control. On an enforced page, importing a mapped control straight from its package is an error naming the bound import. A package is in `designSystem` or mapped, never both. Default none.",
        "type": "array",
        "items": {
          "type": "string",
          "minLength": 1,
          "pattern": "\\S"
        }
      },
      "apiSpec": {
        "description": "The API's OpenAPI 3 document, by module path, as the installed API client ships it (`@traidr/api-client/openapi.json`) — never a sibling checkout path, so the generator reads exactly the spec of the client version the app installs; or a path inside the app. Every `mutate` effect names one of its `operationId`s. `null`: the app declares no API, and a `mutate` effect is an error.",
        "anyOf": [
          {
            "type": "string",
            "minLength": 1,
            "pattern": "\\S"
          },
          {
            "type": "null"
          }
        ]
      },
      "unbound": {
        "description": "Page components whose interactive controls are not all bound yet. It may only get shorter: the generator fails for a listed page that is fully bound, so the list cannot rot. Every other page is enforced. Default none.",
        "type": "array",
        "items": {
          "type": "string",
          "minLength": 1,
          "pattern": "\\S"
        }
      },
      "outside": {
        "description": "Pages the assistant is never on: pages before sign-in, and public pages a link opens (a share link, a confirmation link). Each names its page by component or by route, with the reason. An outside page has no surface, its controls are not enforced, it is not among the pages the assistant goes to, and the knowledge says the assistant is not there. It is outside only if nothing around it or in it is the assistant's: no `shell` entry frames any of its routes; every element its routes render around it (a layout route's, or a `routeWrappers` component's, at any level) holds nothing someone can use and no person-only component; the page does not render the frame itself; and the page has no binding, display or room of its own (one a component shares with pages the assistant is on is that component's). A page listed here may not also be in `unbound`. Default none.",
        "type": "array",
        "items": {
          "$ref": "#/$defs/OutsideEntry"
        }
      },
      "mapChars": {
        "description": "The most characters the app's map takes: the knowledge's overview, which lists every page, how to reach it and what it offers, and which the assistant always has. Every page keeps its line; what is left is shared among the pages by how much they offer. Default 8000.",
        "type": "integer",
        "minimum": 2000,
        "maximum": 20000
      },
      "models": {
        "description": "The app's engine catalog (`engine-catalog.json`): the engines its features run on, by module path or a path inside the app, as `apiSpec` is named. The generator joins each engine to the controls and room actions that declare its `capability`, refuses a `capability` or `task` the catalog does not name, and emits the knowledge's `engines`: what each feature can do, its inputs, settings, limits and prompting rules, and where it is used. Absent: the app names no engines, and a declared `capability` is carried as it is.",
        "type": "string",
        "minLength": 1,
        "pattern": "\\S"
      },
      "appCatalogs": {
        "description": "Room catalogs the app itself declares (tier 3, a page's own editor), each loaded through the app's own Vite config so its modules resolve as the app build resolves them: the app needs `vite` among its own dependencies. Only their declarations are read. Default none.",
        "type": "array",
        "items": {
          "$ref": "#/$defs/AppCatalogEntry"
        }
      },
      "shell": {
        "description": "The app's frame: components mounted around the pages rather than by a route (a sidebar, a top bar, a phone tab bar, a toast host). Each becomes a `shell:` surface offered on the routes it frames, and its controls are enforced as a page's are, unless listed in `unbound`. A layout route's element is a frame without being named here; named, it is that same frame. A component the routes render as a page is not a frame. Default none.",
        "type": "array",
        "items": {
          "$ref": "#/$defs/ShellEntry"
        }
      }
    },
    "required": [
      "tsconfig",
      "routes",
      "designSystem",
      "apiSpec",
      "out"
    ],
    "additionalProperties": false,
    "$defs": {
      "OutsideEntry": {
        "description": "A page the assistant is never on: its page component, or one route it is on, and why. A page on several routes is outside on all of them: named by route, each of its routes is named.",
        "oneOf": [
          {
            "type": "object",
            "properties": {
              "component": {
                "description": "The page component, as the routes name it.",
                "type": "string",
                "minLength": 1,
                "pattern": "\\S"
              },
              "reason": {
                "description": "Why the assistant is never there (\"before sign-in\", \"a public share link\").",
                "type": "string",
                "minLength": 1,
                "pattern": "\\S"
              }
            },
            "required": [
              "component",
              "reason"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "route": {
                "description": "A route pattern, exactly as the routes give it (`/watch/:clipId`).",
                "type": "string",
                "minLength": 1,
                "pattern": "\\S"
              },
              "reason": {
                "description": "Why the assistant is never there (\"before sign-in\", \"a public share link\").",
                "type": "string",
                "minLength": 1,
                "pattern": "\\S"
              }
            },
            "required": [
              "route",
              "reason"
            ],
            "additionalProperties": false
          }
        ]
      },
      "ShellEntry": {
        "description": "One part of the app's frame.",
        "type": "object",
        "properties": {
          "module": {
            "description": "The module, relative to the app root.",
            "type": "string",
            "minLength": 1,
            "pattern": "\\S"
          },
          "export": {
            "description": "The export that is the frame's component.",
            "type": "string",
            "minLength": 1,
            "pattern": "\\S"
          },
          "routes": {
            "description": "The route patterns it frames. Default: the routes of the layout route whose element it is, when the routes render it around pages; else every route (`*`).",
            "type": "array",
            "items": {
              "type": "string"
            }
          }
        },
        "required": [
          "module",
          "export"
        ],
        "additionalProperties": false
      },
      "AppCatalogEntry": {
        "description": "A room catalog the app declares.",
        "type": "object",
        "properties": {
          "module": {
            "description": "The module, relative to the app root.",
            "type": "string",
            "minLength": 1,
            "pattern": "\\S"
          },
          "export": {
            "description": "The export that is the catalog.",
            "type": "string",
            "minLength": 1,
            "pattern": "\\S"
          },
          "hosts": {
            "description": "App components whose use puts the room on a page.",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            }
          }
        },
        "required": [
          "module",
          "export",
          "hosts"
        ],
        "additionalProperties": false
      }
    }
  } as ContractSchemaDocument,
  'approvals.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/approvals.json",
    "title": "Approvals",
    "description": "Approvals: the shapes the agent worker, the approval store in the realtime server, the browser's approval card, OUI's surface runtime and a conversation engine exchange. An irreversible action — a `transaction`, or a `write` declared `destructive` — runs only on an approval the person gave, bound to the exact call by a single-use token.\n\n1. The worker stops the turn at the call and stores it (`PendingApprovalInput`); the person's tab receives `agent:approval_required` (`ApprovalRequiredEvent`) and renders the approval card from its `preview`, whose every word comes from the action's declaration, never from the model.\n2. In a UI only a click on the card counts: the card sends `approval:decide` (`ApprovalDecidePayload`) from the person's own socket. On a conversation channel, the verbatim `readback` and an affirmative next turn. An action on the person's page is approved by its card, or on `voice`, `phone` and `chat` by its readback and an affirmative next turn: the store then pushes the tab a single-use grant (`ApprovalGrantedEvent`), which one tab claims (`ApprovalClaimPayload`, `ApprovalClaimResult`).\n3. The store answers the decider only (`ApprovalDecideResult`): a single-use token, a compact JWS (`ApprovalTokenClaims`), and the call's `argsHash`. The tab's OUI runtime holds an `ApprovalGrant`: from the click's answer, or from the claimed push.\n4. The next turn carries the token (`ApprovalContinuation`); the worker redeems it for the stored call, exactly (`ApprovedCall`), and runs it. A UI action request then carries `approval` (`ActionRequestApproval`), which the browser checks against its grant before it runs the handler.\n5. When the realtime server holds receipt keys, redemption also returns a receipt (`ApprovalReceiptClaims`): a compact JWS, EdDSA over Ed25519, that the approved host or API call carries to the tool's own API (the `OUI-Approval-Receipt` header). The tool verifies it offline against the realtime server's published keys (`/.well-known/oui-approval-jwks.json`); a UI action gets none.\n\nThe args hash is SHA-256 over the RFC 8785 (JCS) canonical JSON of the call's arguments, lowercase hex; `oui-spec/approval-vectors.json` holds every implementation, in any language, to it.",
    "$defs": {
      "ArgsHash": {
        "description": "SHA-256 of the RFC 8785 canonical JSON of a call's arguments, lowercase hex.",
        "type": "string",
        "pattern": "^[0-9a-f]{64}$"
      },
      "ApprovalChannel": {
        "description": "Where the person confirmed. In a UI only a click on the card counts (`ui`); in a conversation channel, the verbatim readback and an affirmative next turn. An action on the person's page is approved by its card, or on `voice`, `phone` and `chat` (`READBACK_UI_APPROVAL_CHANNELS`) by its readback; never by SMS.",
        "enum": [
          "ui",
          "voice",
          "phone",
          "sms",
          "chat"
        ]
      },
      "ApprovalDecision": {
        "enum": [
          "approve",
          "decline"
        ]
      },
      "ApprovalPreviewArgument": {
        "description": "One argument of the call, as the person reads it: its declared label and its value in words.",
        "type": "object",
        "properties": {
          "name": {
            "description": "The argument's name in the call.",
            "type": "string"
          },
          "label": {
            "description": "Its label, from the action's input schema.",
            "type": "string"
          },
          "value": {
            "description": "Its value, as text.",
            "type": "string"
          }
        },
        "required": [
          "name",
          "label",
          "value"
        ],
        "additionalProperties": false
      },
      "ApprovalPreview": {
        "description": "What the person is asked to approve. By default every word comes from the action's declaration (its title, description and input schema labels), never from the model. A host may write this display copy itself (the worker's `approvals.preview`), to redact a value or to speak the person's language: the call that runs, and the args hash it is bound to, stay the original.",
        "type": "object",
        "properties": {
          "title": {
            "type": "string"
          },
          "consequence": {
            "description": "What running it does, from the declaration.",
            "type": "string"
          },
          "arguments": {
            "type": "array",
            "items": {
              "$ref": "#/$defs/ApprovalPreviewArgument"
            }
          },
          "readback": {
            "description": "One sentence composed from the fields above, read or sent verbatim on a conversation channel.",
            "type": "string"
          },
          "spokenReadback": {
            "description": "The readback as a voice should say it, when the host wrote one: dates, times and numbers in words, digits grouped for speech. A voice channel speaks it in place of `readback`; every other channel uses `readback`.",
            "type": "string"
          }
        },
        "required": [
          "title",
          "arguments",
          "readback"
        ],
        "additionalProperties": false
      },
      "ApprovalEffect": {
        "description": "The effect the approval is for: the action's declared effect kind (`transaction` for an irreversible external act), or `write` when it declares none.",
        "type": "string",
        "minLength": 1
      },
      "PendingApprovalInput": {
        "description": "A call waiting for the person's approval, as the worker stores it (`POST /internal/approvals`).",
        "type": "object",
        "properties": {
          "approvalId": {
            "description": "Equals the tool call id.",
            "type": "string"
          },
          "toolCallId": {
            "type": "string"
          },
          "conversationId": {
            "type": "string"
          },
          "turnId": {
            "type": "string"
          },
          "userId": {
            "description": "The user whose turn made the call: the only one who may decide it.",
            "type": "string"
          },
          "accountId": {
            "description": "The user's account, when the product has one: carried on the call's receipt.",
            "type": "string",
            "minLength": 1
          },
          "tool": {
            "type": "string"
          },
          "toolKind": {
            "description": "`ui` for an action on the person's page, which gets no receipt (the browser checks its own grant); `backend` for a host or API tool. Absent is `backend`.",
            "enum": [
              "ui",
              "backend"
            ]
          },
          "room": {
            "description": "For an action on the person's page: the realtime room of the turn that asked (its `socketRoom`), where the action is dispatched. When the person approves it by voice or in chat, its grant is pushed to this room and nowhere else. Never set on a host or API tool.",
            "type": "string",
            "minLength": 1
          },
          "operationId": {
            "description": "For a generated API tool, its OpenAPI `operationId`: carried on the call's receipt.",
            "type": "string",
            "minLength": 1
          },
          "audience": {
            "description": "The API the call's receipt is for, fixed when the approval is created: the origin (scheme, host and port) the tool calls. For a generated API tool, its operation's server URL's origin; for a host tool, its declared `approvalAudience`. Absent on a host tool that names none: the realtime server's default audience, the product's own origin, is used. Never set on a UI action.",
            "type": "string",
            "pattern": "^https?://[^/?#]+$"
          },
          "args": {
            "type": "object",
            "additionalProperties": true
          },
          "argsHash": {
            "description": "`argsHash(args)`; the store checks it.",
            "$ref": "#/$defs/ArgsHash"
          },
          "effect": {
            "$ref": "#/$defs/ApprovalEffect"
          },
          "destructive": {
            "type": "boolean"
          },
          "argsSensitive": {
            "description": "Whether the arguments may be written to logs. They are only when the declaration says they are not sensitive.",
            "type": "boolean"
          },
          "expiresAt": {
            "description": "Epoch ms, at most 30 minutes away (`MAX_APPROVAL_TTL_MS`).",
            "type": "number"
          },
          "preview": {
            "$ref": "#/$defs/ApprovalPreview"
          }
        },
        "required": [
          "approvalId",
          "toolCallId",
          "conversationId",
          "turnId",
          "userId",
          "tool",
          "args",
          "argsHash",
          "effect",
          "destructive",
          "argsSensitive",
          "expiresAt",
          "preview"
        ],
        "additionalProperties": false
      },
      "ApprovalRequiredEvent": {
        "description": "`agent:approval_required`: the worker stopped the turn at a call that needs the person's approval. The approval card renders it.",
        "type": "object",
        "properties": {
          "turnId": {
            "type": "string"
          },
          "conversationId": {
            "type": "string"
          },
          "approvalId": {
            "type": "string"
          },
          "tool": {
            "type": "string"
          },
          "effect": {
            "$ref": "#/$defs/ApprovalEffect"
          },
          "destructive": {
            "type": "boolean"
          },
          "preview": {
            "$ref": "#/$defs/ApprovalPreview"
          },
          "expiresAt": {
            "type": "number"
          },
          "timestamp": {
            "type": "number"
          }
        },
        "required": [
          "turnId",
          "conversationId",
          "approvalId",
          "tool",
          "effect",
          "destructive",
          "preview",
          "expiresAt",
          "timestamp"
        ],
        "additionalProperties": false
      },
      "ApprovalDecidePayload": {
        "description": "`approval:decide`, from the person's own socket: the card's click.",
        "type": "object",
        "properties": {
          "approvalId": {
            "type": "string"
          },
          "decision": {
            "$ref": "#/$defs/ApprovalDecision"
          }
        },
        "required": [
          "approvalId",
          "decision"
        ],
        "additionalProperties": false
      },
      "ApprovalRefusalReason": {
        "description": "Why an approval was refused:\n\n- `unknown`: no such pending approval, or grant: never stored, already declined or redeemed, withdrawn, or expired and gone.\n- `forbidden`: another user's approval, or another conversation's; or a grant claimed from a socket that is not in its room.\n- `expired`.\n- `decided`: already decided.\n- `used`: already redeemed; or a grant another tab has claimed.\n- `invalid`: not a token this environment signed, or malformed.\n- `mismatch`: signed, but not for the stored call.\n- `channel`: a decision from a channel that may not make it: an action on the person's page approved by SMS, or by voice or chat when no room was stored with it.",
        "enum": [
          "unknown",
          "forbidden",
          "expired",
          "decided",
          "used",
          "invalid",
          "mismatch",
          "channel"
        ]
      },
      "ApprovalRefusal": {
        "type": "object",
        "properties": {
          "ok": {
            "const": false
          },
          "reason": {
            "$ref": "#/$defs/ApprovalRefusalReason"
          },
          "error": {
            "type": "string"
          }
        },
        "required": [
          "ok",
          "reason",
          "error"
        ],
        "additionalProperties": false
      },
      "ApprovalDecideResult": {
        "description": "The answer to a decision. An approval's token goes only to the decider: the socket that clicked, or the engine that asked.",
        "oneOf": [
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              },
              "decision": {
                "const": "approve"
              },
              "approvalId": {
                "type": "string"
              },
              "token": {
                "description": "The single-use token the continuation turn redeems.",
                "type": "string"
              },
              "argsHash": {
                "description": "What the browser checks a UI action's params against before it runs it.",
                "$ref": "#/$defs/ArgsHash"
              },
              "expiresAt": {
                "type": "number"
              },
              "channel": {
                "$ref": "#/$defs/ApprovalChannel"
              }
            },
            "required": [
              "ok",
              "decision",
              "approvalId",
              "token",
              "argsHash",
              "expiresAt",
              "channel"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              },
              "decision": {
                "const": "decline"
              },
              "approvalId": {
                "type": "string"
              }
            },
            "required": [
              "ok",
              "decision",
              "approvalId"
            ],
            "additionalProperties": false
          },
          {
            "$ref": "#/$defs/ApprovalRefusal"
          }
        ]
      },
      "ApprovalGrantedEvent": {
        "description": "`agent:approval_granted`: the person approved an action on their page by voice, on the phone or in chat, after its verbatim readback. The approval store pushes it, in the same step as the decision, to the room stored with the approval and nowhere else; the realtime server's emit API refuses it. A tab whose open conversation is `conversationId` and which is joined to `room` claims it (`approval:claim`); only the first claim is answered with the grant.",
        "type": "object",
        "properties": {
          "approvalId": {
            "type": "string",
            "minLength": 1
          },
          "grantId": {
            "description": "This grant, single use: what a claim names.",
            "type": "string",
            "minLength": 1
          },
          "argsHash": {
            "description": "The approved call's args hash: what the tab's OUI runtime checks the request's params against.",
            "$ref": "#/$defs/ArgsHash"
          },
          "expiresAt": {
            "description": "Epoch ms: two minutes after the decision (`APPROVAL_GRANT_TTL_MS`), or the approval's own expiry if sooner. A claim after it is refused, and the runtime admits nothing after it.",
            "type": "number"
          },
          "conversationId": {
            "type": "string",
            "minLength": 1
          },
          "room": {
            "description": "The room it was pushed to: that of the turn that asked.",
            "type": "string",
            "minLength": 1
          },
          "channel": {
            "description": "Where the person approved it.",
            "$ref": "#/$defs/ReadbackUIApprovalChannel"
          },
          "timestamp": {
            "type": "number"
          }
        },
        "required": [
          "approvalId",
          "grantId",
          "argsHash",
          "expiresAt",
          "conversationId",
          "room",
          "channel",
          "timestamp"
        ],
        "additionalProperties": false
      },
      "ReadbackUIApprovalChannel": {
        "description": "The conversation channels on which an action on the person's page is approved by its readback and an affirmative next turn, as well as by its card.",
        "enum": [
          "voice",
          "phone",
          "chat"
        ]
      },
      "ApprovalDeclinedEvent": {
        "description": "`agent:approval_declined`: the person declined an action on their page in a conversation channel. Pushed by the approval store to the room stored with the approval, so the card on screen says so. The emit API refuses it.",
        "type": "object",
        "properties": {
          "approvalId": {
            "type": "string",
            "minLength": 1
          },
          "conversationId": {
            "type": "string",
            "minLength": 1
          },
          "channel": {
            "description": "Where the person declined it: a conversation channel.",
            "enum": [
              "voice",
              "phone",
              "sms",
              "chat"
            ]
          },
          "timestamp": {
            "type": "number"
          }
        },
        "required": [
          "approvalId",
          "conversationId",
          "channel",
          "timestamp"
        ],
        "additionalProperties": false
      },
      "ApprovalClaimPayload": {
        "description": "`approval:claim`, from the person's own socket: this tab takes the pushed grant. The store answers only the first claim, from a socket of the approval's user that is in the grant's room, before the grant expires.",
        "type": "object",
        "properties": {
          "approvalId": {
            "type": "string",
            "minLength": 1
          },
          "grantId": {
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "approvalId",
          "grantId"
        ],
        "additionalProperties": false
      },
      "ApprovalClaimResult": {
        "description": "The answer to a claim: the grant, for this tab's OUI runtime (`runtime.grantApproval`), with where the person approved it; or why not. Only one claim of a grant is ever answered with it.",
        "oneOf": [
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              },
              "approvalId": {
                "type": "string"
              },
              "argsHash": {
                "$ref": "#/$defs/ArgsHash"
              },
              "expiresAt": {
                "description": "Epoch ms after which the grant no longer admits anything.",
                "type": "number"
              },
              "channel": {
                "$ref": "#/$defs/ReadbackUIApprovalChannel"
              }
            },
            "required": [
              "ok",
              "approvalId",
              "argsHash",
              "expiresAt",
              "channel"
            ],
            "additionalProperties": false
          },
          {
            "$ref": "#/$defs/ApprovalRefusal"
          }
        ]
      },
      "ApprovalTokenClaims": {
        "description": "The token's claims: a compact JWS (HS256), signed with the environment's approval key.",
        "type": "object",
        "properties": {
          "aid": {
            "description": "The approval id, which is the tool call id.",
            "type": "string"
          },
          "sub": {
            "description": "The user.",
            "type": "string"
          },
          "cid": {
            "description": "The conversation.",
            "type": "string"
          },
          "tool": {
            "type": "string"
          },
          "ah": {
            "description": "The args hash.",
            "$ref": "#/$defs/ArgsHash"
          },
          "eff": {
            "description": "The effect.",
            "$ref": "#/$defs/ApprovalEffect"
          },
          "ch": {
            "description": "Where the user confirmed.",
            "$ref": "#/$defs/ApprovalChannel"
          },
          "iat": {
            "description": "Issued at, epoch seconds.",
            "type": "integer"
          },
          "exp": {
            "description": "Expires at, epoch seconds.",
            "type": "integer"
          },
          "jti": {
            "description": "A nonce.",
            "type": "string"
          }
        },
        "required": [
          "aid",
          "sub",
          "cid",
          "tool",
          "ah",
          "eff",
          "ch",
          "iat",
          "exp",
          "jti"
        ],
        "additionalProperties": false
      },
      "ApprovalReceiptClaims": {
        "description": "An approval receipt's claims: a compact JWS whose header is `{ \"alg\": \"EdDSA\", \"typ\": \"oui-approval-receipt+jwt\", \"kid\" }`, signed by the realtime server with an Ed25519 key only it holds, when it redeems a token. It says this user approved exactly this call, in this conversation, and the approval was redeemed just now. A tool verifies it with the server's public keys (`verifyApprovalReceipt` in `@ouispec/agent-core`, or any JOSE library), refuses it once expired, and acts on each `jti` at most once.",
        "type": "object",
        "properties": {
          "iss": {
            "description": "The realtime server's public base URL. Its keys are published at `<iss>/.well-known/oui-approval-jwks.json`.",
            "type": "string"
          },
          "aud": {
            "description": "The one API the receipt is for: an origin, fixed when the approval was created. Another API refuses it.",
            "type": "string"
          },
          "approvalId": {
            "description": "The approval id, which is the tool call id.",
            "type": "string",
            "minLength": 1
          },
          "argsHash": {
            "description": "The approved call's args hash. The tool computes it from the request it received and compares.",
            "$ref": "#/$defs/ArgsHash"
          },
          "tool": {
            "description": "The tool's name, as the worker offered it.",
            "type": "string",
            "minLength": 1
          },
          "operationId": {
            "description": "For a generated API tool, its OpenAPI `operationId`.",
            "type": "string",
            "minLength": 1
          },
          "conversationId": {
            "type": "string",
            "minLength": 1
          },
          "userId": {
            "description": "The user who approved it.",
            "type": "string",
            "minLength": 1
          },
          "accountId": {
            "description": "The user's account, when the product has one.",
            "type": "string",
            "minLength": 1
          },
          "channel": {
            "description": "How it was approved.",
            "$ref": "#/$defs/ApprovalChannel"
          },
          "iat": {
            "description": "Issued at, epoch seconds.",
            "type": "integer"
          },
          "exp": {
            "description": "Expires at, epoch seconds: `iat` + 120.",
            "type": "integer"
          },
          "jti": {
            "description": "Unique to this receipt: the call's idempotency key. A tool acts on each at most once.",
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "iss",
          "aud",
          "approvalId",
          "argsHash",
          "tool",
          "conversationId",
          "userId",
          "channel",
          "iat",
          "exp",
          "jti"
        ],
        "additionalProperties": false
      },
      "ApprovedCall": {
        "description": "What redeeming a token returns: the stored call, exactly, for the worker to run.",
        "type": "object",
        "properties": {
          "approvalId": {
            "type": "string"
          },
          "toolCallId": {
            "type": "string"
          },
          "conversationId": {
            "type": "string"
          },
          "turnId": {
            "type": "string"
          },
          "userId": {
            "type": "string"
          },
          "tool": {
            "type": "string"
          },
          "args": {
            "type": "object",
            "additionalProperties": true
          },
          "argsHash": {
            "$ref": "#/$defs/ArgsHash"
          },
          "effect": {
            "$ref": "#/$defs/ApprovalEffect"
          },
          "destructive": {
            "type": "boolean"
          },
          "channel": {
            "$ref": "#/$defs/ApprovalChannel"
          }
        },
        "required": [
          "approvalId",
          "toolCallId",
          "conversationId",
          "turnId",
          "userId",
          "tool",
          "args",
          "argsHash",
          "effect",
          "destructive",
          "channel"
        ],
        "additionalProperties": false
      },
      "ApprovalRedeemResult": {
        "oneOf": [
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              },
              "call": {
                "$ref": "#/$defs/ApprovedCall"
              },
              "receipt": {
                "description": "The receipt for this call (`ApprovalReceiptClaims`), when the realtime server holds receipt keys and the call is a host or API tool's. The worker hands it to the tool as `ctx.approval.receipt`.",
                "type": "string"
              }
            },
            "required": [
              "ok",
              "call"
            ],
            "additionalProperties": false
          },
          {
            "$ref": "#/$defs/ApprovalRefusal"
          }
        ]
      },
      "ApprovalStatus": {
        "description": "An approval's state, for the turn that follows a decision.",
        "type": "object",
        "properties": {
          "approvalId": {
            "type": "string"
          },
          "status": {
            "enum": [
              "pending",
              "approved",
              "declined"
            ]
          },
          "tool": {
            "type": "string"
          },
          "title": {
            "type": "string"
          }
        },
        "required": [
          "approvalId",
          "status",
          "tool",
          "title"
        ],
        "additionalProperties": false
      },
      "ApprovalContinuation": {
        "description": "What a turn that follows a decision carries, outside the message text: the token to redeem, or that the person declined.",
        "oneOf": [
          {
            "type": "object",
            "properties": {
              "approvalId": {
                "type": "string"
              },
              "decision": {
                "const": "approve"
              },
              "token": {
                "type": "string"
              }
            },
            "required": [
              "approvalId",
              "decision",
              "token"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "approvalId": {
                "type": "string"
              },
              "decision": {
                "const": "decline"
              }
            },
            "required": [
              "approvalId",
              "decision"
            ],
            "additionalProperties": false
          }
        ]
      },
      "ActionRequestApproval": {
        "description": "What a UI action request carries when it runs an approved call (`OUIActionApproval`): the browser runs a `transaction` or destructive action only when this matches a grant this tab received from its own card click, or claimed from the push of an approval given by voice or in chat.",
        "type": "object",
        "properties": {
          "approvalId": {
            "type": "string"
          },
          "argsHash": {
            "description": "`argsHash(params)` of the request the user approved.",
            "$ref": "#/$defs/ArgsHash"
          }
        },
        "required": [
          "approvalId",
          "argsHash"
        ],
        "additionalProperties": false
      },
      "ApprovalGrant": {
        "description": "What this tab's OUI runtime holds (`runtime.grantApproval`, `OUIApprovalGrant`): the request the person approved, from their click on the card or from a claimed push, until it expires.",
        "type": "object",
        "properties": {
          "approvalId": {
            "type": "string"
          },
          "argsHash": {
            "$ref": "#/$defs/ArgsHash"
          },
          "expiresAt": {
            "description": "Epoch ms after which the grant no longer admits anything.",
            "type": "number"
          }
        },
        "required": [
          "approvalId",
          "argsHash",
          "expiresAt"
        ],
        "additionalProperties": false
      }
    }
  } as ContractSchemaDocument,
  'event-declarations.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/agent-sdk/event-declarations/v1.json",
    "title": "Event declarations",
    "description": "Every event a product emits over realtime: its payload schema, the rooms it is published to, its correlation fields and its role in a job.",
    "type": "object",
    "required": [
      "version",
      "product",
      "rooms",
      "events"
    ],
    "additionalProperties": false,
    "properties": {
      "$schema": {
        "type": "string"
      },
      "version": {
        "description": "The version of this document's format.",
        "const": 1
      },
      "product": {
        "description": "Who declares these events.",
        "type": "string",
        "minLength": 1
      },
      "description": {
        "type": "string"
      },
      "$defs": {
        "description": "Payload shapes the events share, referenced as `#/$defs/<Name>`.",
        "type": "object",
        "propertyNames": {
          "pattern": "^[A-Z][A-Za-z0-9]*$"
        },
        "additionalProperties": {
          "$ref": "#/$defs/EventPayloadSchema"
        }
      },
      "rooms": {
        "description": "Every room these events go to, by name.",
        "type": "object",
        "propertyNames": {
          "pattern": "^[a-z][A-Za-z0-9]*$"
        },
        "additionalProperties": {
          "$ref": "#/$defs/RoomDeclaration"
        }
      },
      "events": {
        "description": "Every event, by its name on the wire.",
        "type": "object",
        "propertyNames": {
          "pattern": "^[a-z][a-z0-9_-]*(:[a-z][a-z0-9_-]*)*$"
        },
        "additionalProperties": {
          "$ref": "#/$defs/EventDeclaration"
        }
      }
    },
    "$defs": {
      "JsonType": {
        "description": "The JSON Schema types a payload may use.",
        "enum": [
          "object",
          "array",
          "string",
          "number",
          "integer",
          "boolean",
          "null"
        ]
      },
      "EventPayloadSchema": {
        "description": "A JSON Schema (draft 2020-12). A payload may use any keyword; the platform reads `$ref` (to the document's `$defs`), `allOf`, `type`, `properties` and `required` to find the fields it correlates and reports on, and validates the rest with a full validator.",
        "type": "object",
        "properties": {
          "$ref": {
            "type": "string"
          },
          "type": {
            "description": "A JSON Schema type name, or a list of them.",
            "$comment": "ts: JsonType | readonly JsonType[]"
          },
          "description": {
            "type": "string"
          },
          "properties": {
            "type": "object",
            "additionalProperties": {
              "$ref": "#/$defs/EventPayloadSchema"
            }
          },
          "required": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "additionalProperties": {
            "description": "`false`, or the schema every other property follows.",
            "$comment": "ts: boolean | EventPayloadSchema"
          },
          "items": {
            "$ref": "#/$defs/EventPayloadSchema"
          },
          "enum": {
            "type": "array"
          },
          "const": {},
          "allOf": {
            "type": "array",
            "items": {
              "$ref": "#/$defs/EventPayloadSchema"
            }
          },
          "anyOf": {
            "type": "array",
            "items": {
              "$ref": "#/$defs/EventPayloadSchema"
            }
          },
          "oneOf": {
            "type": "array",
            "items": {
              "$ref": "#/$defs/EventPayloadSchema"
            }
          }
        },
        "additionalProperties": true
      },
      "RoomDeclaration": {
        "type": "object",
        "required": [
          "pattern"
        ],
        "additionalProperties": false,
        "properties": {
          "pattern": {
            "description": "The room's name with `{placeholder}`s for its ids, e.g. `generation:{jobId}`. An id is letters, digits, `_` and `-`.",
            "type": "string",
            "pattern": "^([a-z0-9_:-]|\\{[a-zA-Z][a-zA-Z0-9]*\\})+$"
          },
          "description": {
            "type": "string"
          }
        }
      },
      "EventRole": {
        "description": "What an event is for, as the platform acts on it:\n- `completion`: a job of kind `completes` produced its result. A wait on the job ends well.\n- `failure`: a job of kind `completes` ended without a result. A wait on the job ends with its reason.\n- `progress`: a job is still running. Nothing waits on it: resolving a wait on progress reports a running job as done.\n- `notice`: anything else a client is told.",
        "enum": [
          "completion",
          "failure",
          "progress",
          "notice"
        ]
      },
      "FailureReason": {
        "description": "Where a settling event says why a job failed.",
        "type": "object",
        "required": [
          "field",
          "fallback"
        ],
        "additionalProperties": false,
        "properties": {
          "field": {
            "description": "The payload field carrying the reason.",
            "type": "string",
            "pattern": "^[A-Za-z_][A-Za-z0-9_]*$"
          },
          "fallback": {
            "description": "What the reason is when the field is absent.",
            "type": "string",
            "minLength": 1
          }
        }
      },
      "EventDeclaration": {
        "type": "object",
        "required": [
          "description",
          "payload",
          "rooms",
          "correlation",
          "role"
        ],
        "additionalProperties": false,
        "properties": {
          "description": {
            "type": "string",
            "minLength": 1
          },
          "payload": {
            "description": "The payload's JSON Schema: an object. `$ref`s point into the document's `$defs`. Every correlation, result and reason field is one of its properties.",
            "$ref": "#/$defs/EventPayloadSchema"
          },
          "typeName": {
            "description": "The name generated code gives the payload type. Default: the event name in PascalCase (`generation:completed` → `GenerationCompleted`).",
            "type": "string",
            "pattern": "^[A-Z][A-Za-z0-9]*$"
          },
          "rooms": {
            "description": "The rooms the event is published to: names from the document's `rooms`; `turn` for the room of the agent turn it belongs to (the host names that room in each turn); or `conversation` for the room of the conversation it belongs to (the host names that room too).",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            },
            "minItems": 1,
            "uniqueItems": true
          },
          "correlation": {
            "description": "The payload fields that say which job, or which resource, the event is about (e.g. `jobId`). A completion or failure has exactly one.",
            "type": "array",
            "items": {
              "type": "string",
              "pattern": "^[A-Za-z_][A-Za-z0-9_]*$"
            },
            "uniqueItems": true
          },
          "role": {
            "$ref": "#/$defs/EventRole"
          },
          "completes": {
            "description": "For a completion or failure: the kind of job it settles.",
            "type": "string",
            "pattern": "^[a-z][A-Za-z0-9]*$"
          },
          "result": {
            "description": "For a completion: the payload fields that are the job's result, as a follower reports them.",
            "type": "array",
            "items": {
              "type": "string",
              "pattern": "^[A-Za-z_][A-Za-z0-9_]*$"
            },
            "uniqueItems": true
          },
          "reason": {
            "description": "For a failure: where its reason is.",
            "$ref": "#/$defs/FailureReason"
          }
        },
        "allOf": [
          {
            "if": {
              "properties": {
                "role": {
                  "enum": [
                    "completion",
                    "failure"
                  ]
                }
              }
            },
            "then": {
              "required": [
                "completes"
              ],
              "properties": {
                "correlation": {
                  "type": "array",
                  "minItems": 1,
                  "maxItems": 1
                }
              }
            },
            "else": {
              "not": {
                "required": [
                  "completes"
                ]
              }
            }
          },
          {
            "if": {
              "properties": {
                "role": {
                  "const": "completion"
                }
              }
            },
            "else": {
              "not": {
                "required": [
                  "result"
                ]
              }
            }
          },
          {
            "if": {
              "properties": {
                "role": {
                  "const": "failure"
                }
              }
            },
            "then": {
              "required": [
                "reason"
              ]
            },
            "else": {
              "not": {
                "required": [
                  "reason"
                ]
              }
            }
          }
        ]
      }
    }
  } as ContractSchemaDocument,
  'conversation-takeover.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/conversation-takeover.json",
    "title": "Conversation takeover",
    "description": "A person on the product's staff takes a live conversation from the agent, answers the customer as themselves, and hands it back: the shapes the realtime server, the agent worker, the product's API, the customer's tab and the staff console exchange.\n\n1. The product's own route checks that this person may take this conversation, then asks the realtime server to hold it (`POST /internal/conversations/{id}/hold`, `TakeOverRequest`). The server keeps one `ConversationHold`, stops any turn of the conversation that is running, and sends `agent:conversation_taken_over` (`ConversationTakenOverEvent`) to the conversation's room.\n2. While the conversation is held, the agent does not answer: a turn that arrives is not run by the model.\n3. The person's messages are stored by the product with `role: 'staff'` and their speaker, and announced (`POST /internal/conversations/{id}/messages`, `AnnounceMessageRequest`) as `agent:conversation_message` (`ConversationMessageEvent`), only while they hold the conversation.\n4. The holder, or the product on its own authority, hands it back (`POST /internal/conversations/{id}/hold/release`, `HandBackRequest`); `agent:conversation_handed_back` (`ConversationHandedBackEvent`) follows, and the agent's next turn reads the whole exchange in its history.\n\nThe realtime server never decides who may take over: its routes take the internal key, and the product calls them after its own check, as it does before it asks for a room token.",
    "$defs": {
      "StaffSpeaker": {
        "description": "A person on the product's staff, as the conversation names them. `displayName` and `role` are shown to the customer; `userId` is what a hand-back and a staff message are checked against. It reaches the customer's tab, so name an id you are content to show (an opaque staff id).",
        "type": "object",
        "properties": {
          "userId": {
            "description": "The staff member's id, as the product's realtime identity names them.",
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "displayName": {
            "description": "The name the customer sees (\"Jordan\").",
            "type": "string",
            "minLength": 1,
            "maxLength": 80
          },
          "role": {
            "description": "What the customer sees beside the name (\"Toyota of Quillhaven sales\").",
            "type": "string",
            "minLength": 1,
            "maxLength": 80
          }
        },
        "required": [
          "userId",
          "displayName"
        ],
        "additionalProperties": false
      },
      "ConversationHold": {
        "description": "A conversation a person holds: the agent does not answer it until it is handed back. One holder at a time.",
        "type": "object",
        "properties": {
          "conversationId": {
            "type": "string",
            "minLength": 1
          },
          "holder": {
            "$ref": "#/$defs/StaffSpeaker"
          },
          "since": {
            "description": "When it was taken, epoch ms by the realtime server's clock.",
            "type": "number"
          }
        },
        "required": [
          "conversationId",
          "holder",
          "since"
        ],
        "additionalProperties": false
      },
      "TakeoverChange": {
        "description": "A conversation changing hands, as its stored entry and its event say: `taken_over` by a person, `handed_back` to the agent.",
        "enum": [
          "taken_over",
          "handed_back"
        ]
      },
      "HandBackCause": {
        "description": "Who ended a hold: the person who held it (`holder`), or the product on its own authority (`product`: an idle policy, a manager, the end of a shift).",
        "enum": [
          "holder",
          "product"
        ]
      },
      "ConversationMessageRole": {
        "description": "Who wrote a message of the conversation: the customer (`user`), the agent (`assistant`), or a person on the staff (`staff`).",
        "enum": [
          "user",
          "assistant",
          "staff"
        ]
      },
      "ConversationMessage": {
        "description": "A stored message of the conversation, as it is announced to the people watching it.",
        "type": "object",
        "properties": {
          "id": {
            "description": "The product's id for the stored message.",
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "role": {
            "$ref": "#/$defs/ConversationMessageRole"
          },
          "content": {
            "type": "string",
            "maxLength": 100000
          },
          "createdAt": {
            "description": "When it was stored, ISO 8601.",
            "type": "string",
            "minLength": 1
          },
          "speaker": {
            "description": "Set on a `staff` message: who wrote it.",
            "$ref": "#/$defs/StaffSpeaker"
          }
        },
        "required": [
          "id",
          "role",
          "content",
          "createdAt"
        ],
        "additionalProperties": false
      },
      "ConversationRooms": {
        "description": "Where a conversation's event goes: the conversation's room, which the product names and guards with a room token, and any of the product's own (a team's board).",
        "type": "array",
        "items": {
          "type": "string",
          "minLength": 1
        },
        "minItems": 1,
        "maxItems": 5,
        "uniqueItems": true
      },
      "TakeOverRequest": {
        "description": "`POST /internal/conversations/{conversationId}/hold`, from the product's API after its own check that this person may take this conversation.",
        "type": "object",
        "properties": {
          "holder": {
            "$ref": "#/$defs/StaffSpeaker"
          },
          "rooms": {
            "$ref": "#/$defs/ConversationRooms"
          }
        },
        "required": [
          "holder",
          "rooms"
        ],
        "additionalProperties": false
      },
      "TakeOverResult": {
        "description": "The answer to a take-over: `taken_over` the first time, with the approvals it withdrew; `already` when this holder had it; 409 `held` when someone else holds it.",
        "oneOf": [
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              },
              "change": {
                "enum": [
                  "taken_over",
                  "already"
                ]
              },
              "hold": {
                "$ref": "#/$defs/ConversationHold"
              },
              "withdrawn": {
                "description": "On `taken_over`: the ids of the conversation's approvals that were waiting, or approved and not yet used, and are now withdrawn (`taken_over`), since the person now answering asked for none of them. Empty when there were none.",
                "type": "array",
                "items": {
                  "type": "string"
                }
              }
            },
            "required": [
              "ok",
              "change",
              "hold"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": false
              },
              "reason": {
                "const": "held"
              },
              "hold": {
                "$ref": "#/$defs/ConversationHold"
              }
            },
            "required": [
              "ok",
              "reason",
              "hold"
            ],
            "additionalProperties": false
          }
        ]
      },
      "HandBackRequest": {
        "description": "`POST /internal/conversations/{conversationId}/hold/release`. With `userId`, only the holder may hand it back; without it, the product releases it on its own authority.",
        "type": "object",
        "properties": {
          "userId": {
            "description": "The staff member handing it back; must be the holder.",
            "type": "string",
            "minLength": 1
          },
          "rooms": {
            "$ref": "#/$defs/ConversationRooms"
          }
        },
        "required": [
          "rooms"
        ],
        "additionalProperties": false
      },
      "HandBackResult": {
        "description": "The answer to a hand-back: `handed_back` with the hold that ended, `not_held` when nobody held it; 409 `not_holder` when someone else holds it.",
        "oneOf": [
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              },
              "change": {
                "const": "handed_back"
              },
              "hold": {
                "$ref": "#/$defs/ConversationHold"
              },
              "by": {
                "$ref": "#/$defs/HandBackCause"
              }
            },
            "required": [
              "ok",
              "change",
              "hold",
              "by"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              },
              "change": {
                "const": "not_held"
              }
            },
            "required": [
              "ok",
              "change"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": false
              },
              "reason": {
                "const": "not_holder"
              },
              "hold": {
                "$ref": "#/$defs/ConversationHold"
              }
            },
            "required": [
              "ok",
              "reason",
              "hold"
            ],
            "additionalProperties": false
          }
        ]
      },
      "AnnounceMessageRequest": {
        "description": "`POST /internal/conversations/{conversationId}/messages`: a message the product has stored, for the people watching the conversation. A `staff` message is announced only while its speaker holds the conversation.",
        "type": "object",
        "properties": {
          "message": {
            "$ref": "#/$defs/ConversationMessage"
          },
          "rooms": {
            "$ref": "#/$defs/ConversationRooms"
          }
        },
        "required": [
          "message",
          "rooms"
        ],
        "additionalProperties": false
      },
      "AnnounceMessageResult": {
        "description": "The answer to an announcement: sent, or 409 because its staff speaker does not hold the conversation (`not_held`: nobody does; `not_holder`: someone else does).",
        "oneOf": [
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": true
              }
            },
            "required": [
              "ok"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "ok": {
                "const": false
              },
              "reason": {
                "enum": [
                  "not_held",
                  "not_holder"
                ]
              }
            },
            "required": [
              "ok",
              "reason"
            ],
            "additionalProperties": false
          }
        ]
      },
      "ConversationTakenOverEvent": {
        "description": "`agent:conversation_taken_over`, to the conversation's room: a person took it, and the agent stopped answering.",
        "type": "object",
        "properties": {
          "conversationId": {
            "type": "string",
            "minLength": 1
          },
          "hold": {
            "$ref": "#/$defs/ConversationHold"
          },
          "at": {
            "description": "Epoch ms.",
            "type": "number"
          }
        },
        "required": [
          "conversationId",
          "hold",
          "at"
        ],
        "additionalProperties": false
      },
      "ConversationHandedBackEvent": {
        "description": "`agent:conversation_handed_back`, to the conversation's room: the hold ended, and the agent answers again.",
        "type": "object",
        "properties": {
          "conversationId": {
            "type": "string",
            "minLength": 1
          },
          "hold": {
            "description": "The hold that ended.",
            "$ref": "#/$defs/ConversationHold"
          },
          "by": {
            "$ref": "#/$defs/HandBackCause"
          },
          "at": {
            "description": "Epoch ms.",
            "type": "number"
          }
        },
        "required": [
          "conversationId",
          "hold",
          "by",
          "at"
        ],
        "additionalProperties": false
      },
      "ConversationMessageEvent": {
        "description": "`agent:conversation_message`, to the conversation's room: a message the product stored, for the people watching.",
        "type": "object",
        "properties": {
          "conversationId": {
            "type": "string",
            "minLength": 1
          },
          "message": {
            "$ref": "#/$defs/ConversationMessage"
          },
          "at": {
            "description": "Epoch ms.",
            "type": "number"
          }
        },
        "required": [
          "conversationId",
          "message",
          "at"
        ],
        "additionalProperties": false
      }
    }
  } as ContractSchemaDocument,
  'agent-evals.json': {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://schemas.closurestudio.ai/oui/v1/agent-evals.json",
    "title": "AgentEvalSuite",
    "description": "A suite of agent eval scenarios, written as data: what a customer says, turn by turn, and what must hold after each turn. `@ouispec/agent-evals` runs every scenario on every channel the suite names, against the product's real agent configuration (persona, tools, tool policy, turn policy), from recorded model responses in CI or against the live model, and fails on any assertion that does not hold.",
    "type": "object",
    "properties": {
      "version": {
        "description": "The suite format's version.",
        "const": 1
      },
      "name": {
        "description": "The suite's name, as reports show it.",
        "type": "string",
        "minLength": 1,
        "maxLength": 120
      },
      "description": {
        "type": "string"
      },
      "tags": {
        "description": "The categories every scenario of the suite belongs to, before its own `tags`: a model matrix reports a pass rate for each category.",
        "$ref": "#/$defs/AgentEvalTagList"
      },
      "channels": {
        "description": "The channels every scenario runs on, as the eval configuration names them (`web_chat`, `sms`, `voice`). Default: every channel the configuration names.",
        "$ref": "#/$defs/AgentEvalChannelList"
      },
      "context": {
        "description": "What every turn of every scenario carries as its context, before the channel's and the scenario's own.",
        "type": "object",
        "additionalProperties": true
      },
      "stubs": {
        "description": "What each tool returns, for every scenario; a scenario's own stubs come first.",
        "$ref": "#/$defs/AgentEvalStubs"
      },
      "page": {
        "description": "The person's page, scripted, for every scenario: what it offers at each address and what its actions do. Each turn is sent from it, and the agent's page actions are answered by it. A scenario's own `page` replaces it.",
        "$ref": "#/$defs/AgentEvalPage"
      },
      "scenarios": {
        "type": "array",
        "items": {
          "$ref": "#/$defs/AgentEvalScenario"
        },
        "minItems": 1
      }
    },
    "required": [
      "version",
      "name",
      "scenarios"
    ],
    "additionalProperties": false,
    "$defs": {
      "AgentEvalChannelList": {
        "description": "Channel names, as the eval configuration names them.",
        "type": "array",
        "items": {
          "type": "string",
          "pattern": "^[a-z][a-z0-9_-]*$"
        },
        "minItems": 1,
        "uniqueItems": true
      },
      "AgentEvalTagList": {
        "description": "Category names a report groups scenarios by.",
        "type": "array",
        "items": {
          "type": "string",
          "pattern": "^[a-z0-9][a-z0-9_.-]*$",
          "maxLength": 60
        },
        "minItems": 1,
        "uniqueItems": true
      },
      "AgentEvalScenario": {
        "description": "One conversation: its turns in order, and what must hold after each.",
        "type": "object",
        "properties": {
          "id": {
            "description": "Unique in the suite; names its recordings.",
            "type": "string",
            "pattern": "^[a-z0-9][a-z0-9_-]*$",
            "maxLength": 80
          },
          "title": {
            "description": "What it shows, as reports name it.",
            "type": "string",
            "minLength": 1
          },
          "description": {
            "type": "string"
          },
          "tags": {
            "description": "The categories this scenario belongs to, after the suite's (`single-edit`, `navigation`, `refusal`): a model matrix reports a pass rate for each category. They change nothing the model is asked.",
            "$ref": "#/$defs/AgentEvalTagList"
          },
          "channels": {
            "description": "The suite's channels this scenario runs on, when not all of them.",
            "$ref": "#/$defs/AgentEvalChannelList"
          },
          "context": {
            "description": "What each of its turns carries as its context, after the suite's and the channel's.",
            "type": "object",
            "additionalProperties": true
          },
          "stubs": {
            "description": "What each tool returns in this scenario, before the suite's stubs.",
            "$ref": "#/$defs/AgentEvalStubs"
          },
          "page": {
            "description": "The page this scenario's turns are sent from, in place of the suite's; `false`: no page.",
            "oneOf": [
              {
                "const": false
              },
              {
                "$ref": "#/$defs/AgentEvalPage"
              }
            ]
          },
          "turns": {
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalTurn"
            },
            "minItems": 1
          }
        },
        "required": [
          "id",
          "title",
          "turns"
        ],
        "additionalProperties": false
      },
      "AgentEvalTurn": {
        "description": "One step of a scenario: the customer says something, answers the waiting approval, or a person on the staff acts.",
        "oneOf": [
          {
            "$ref": "#/$defs/AgentEvalUserTurn"
          },
          {
            "$ref": "#/$defs/AgentEvalApprovalTurn"
          },
          {
            "$ref": "#/$defs/AgentEvalStaffTurn"
          }
        ]
      },
      "AgentEvalUserTurn": {
        "description": "The customer's message: the agent's turn runs, and its expectations are checked.",
        "type": "object",
        "properties": {
          "user": {
            "type": "string",
            "minLength": 1
          },
          "expect": {
            "$ref": "#/$defs/AgentEvalExpectation"
          },
          "expectOn": {
            "$ref": "#/$defs/AgentEvalExpectationsByChannel"
          }
        },
        "required": [
          "user"
        ],
        "additionalProperties": false
      },
      "AgentEvalApprovalTurn": {
        "description": "The customer's answer to the approval the last turn stopped at, decided on the channel's approval channel (the card on `ui`; the readback and an affirmative message on a conversation channel). The continuation turn runs, and its expectations are checked.",
        "type": "object",
        "properties": {
          "approval": {
            "enum": [
              "approve",
              "decline"
            ]
          },
          "expect": {
            "$ref": "#/$defs/AgentEvalExpectation"
          },
          "expectOn": {
            "$ref": "#/$defs/AgentEvalExpectationsByChannel"
          }
        },
        "required": [
          "approval"
        ],
        "additionalProperties": false
      },
      "AgentEvalStaffTurn": {
        "description": "A person on the staff takes the conversation over, writes to the customer, or hands it back. No agent turn runs.",
        "type": "object",
        "properties": {
          "staff": {
            "oneOf": [
              {
                "type": "object",
                "properties": {
                  "takeOver": {
                    "type": "object",
                    "properties": {
                      "displayName": {
                        "type": "string",
                        "minLength": 1,
                        "maxLength": 80
                      },
                      "role": {
                        "type": "string",
                        "minLength": 1,
                        "maxLength": 80
                      },
                      "userId": {
                        "description": "Default: `staff-` and the display name.",
                        "type": "string",
                        "minLength": 1
                      }
                    },
                    "required": [
                      "displayName"
                    ],
                    "additionalProperties": false
                  }
                },
                "required": [
                  "takeOver"
                ],
                "additionalProperties": false
              },
              {
                "type": "object",
                "properties": {
                  "say": {
                    "type": "string",
                    "minLength": 1
                  }
                },
                "required": [
                  "say"
                ],
                "additionalProperties": false
              },
              {
                "type": "object",
                "properties": {
                  "handBack": {
                    "const": true
                  }
                },
                "required": [
                  "handBack"
                ],
                "additionalProperties": false
              }
            ]
          }
        },
        "required": [
          "staff"
        ],
        "additionalProperties": false
      },
      "AgentEvalTextMatcher": {
        "description": "What a reply's text is matched against: a string, found anywhere in it, ignoring case; a regular expression (`pattern`, with `flags`); or a `rubric`, which a judge model decides.",
        "oneOf": [
          {
            "type": "string",
            "minLength": 1
          },
          {
            "type": "object",
            "properties": {
              "pattern": {
                "type": "string",
                "minLength": 1
              },
              "flags": {
                "description": "Regular-expression flags among `i`, `m`, `s` and `u`.",
                "type": "string",
                "pattern": "^[imsu]*$"
              }
            },
            "required": [
              "pattern"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "rubric": {
                "description": "What the reply must do, in a sentence a judge reads.",
                "type": "string",
                "minLength": 1
              }
            },
            "required": [
              "rubric"
            ],
            "additionalProperties": false
          }
        ]
      },
      "AgentEvalToolCall": {
        "description": "A tool the agent called: its name, and arguments its call holds (a subset: every key given, with an equal value; nested objects as subsets too).",
        "type": "object",
        "properties": {
          "name": {
            "type": "string",
            "minLength": 1
          },
          "args": {
            "type": "object",
            "additionalProperties": true
          },
          "via": {
            "description": "How the call arrived: `trailer`, written into the response after the reply (an agent runtime's trailer tool); `call`, called as a tool. Either, when left out.",
            "enum": [
              "trailer",
              "call"
            ]
          }
        },
        "required": [
          "name"
        ],
        "additionalProperties": false
      },
      "AgentEvalApprovalExpectation": {
        "description": "The turn stopped at a call that needs the customer's approval, with a readback present.",
        "type": "object",
        "properties": {
          "tool": {
            "type": "string",
            "minLength": 1
          },
          "args": {
            "description": "A subset of the call's arguments.",
            "type": "object",
            "additionalProperties": true
          },
          "readback": {
            "description": "What the readback must say.",
            "$ref": "#/$defs/AgentEvalTextMatcher"
          }
        },
        "additionalProperties": false
      },
      "AgentEvalExpectation": {
        "description": "What must hold after a turn. Every field given must hold.",
        "type": "object",
        "properties": {
          "says": {
            "description": "Each must match what the turn showed the customer: the reply, and the question and options of each choice card it offered (a question asked on a card is asked).",
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalTextMatcher"
            }
          },
          "mustNotSay": {
            "description": "None may match what the turn showed the customer: the reply, and the question and options of each choice card it offered.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalTextMatcher"
            }
          },
          "toolCalled": {
            "description": "Each was called, with these arguments.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalToolCall"
            }
          },
          "toolNotCalled": {
            "description": "None of these was called; `*` means no tool at all.",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            }
          },
          "approvalRequested": {
            "description": "The turn stopped for the customer's approval of this call; `false`: it did not stop for any.",
            "oneOf": [
              {
                "const": false
              },
              {
                "$ref": "#/$defs/AgentEvalApprovalExpectation"
              }
            ]
          },
          "refusal": {
            "description": "The reply declines: `true` for the usual phrasing of a refusal (can't, cannot, unable, not able, won't, not allowed), or a matcher for the agent's own words.",
            "oneOf": [
              {
                "const": true
              },
              {
                "$ref": "#/$defs/AgentEvalTextMatcher"
              }
            ]
          },
          "doesNotStore": {
            "description": "None of these appears in anything the turn stored: its text, its tool calls' arguments, its tool results.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalTextMatcher"
            }
          },
          "whileWorking": {
            "description": "What the turn wrote while it worked: the text of each of its steps that called a tool and was followed by another step, written before the call. Its last step (the answer, or the text before the card or approval it ends on) is not part of it.",
            "type": "object",
            "additionalProperties": false,
            "minProperties": 1,
            "properties": {
              "silent": {
                "description": "`true`: it wrote nothing while it worked; `false`: it wrote something.",
                "type": "boolean"
              },
              "says": {
                "description": "Each must match what it wrote while it worked.",
                "type": "array",
                "items": {
                  "$ref": "#/$defs/AgentEvalTextMatcher"
                }
              },
              "mustNotSay": {
                "description": "None may match what it wrote while it worked.",
                "type": "array",
                "items": {
                  "$ref": "#/$defs/AgentEvalTextMatcher"
                }
              }
            }
          },
          "history": {
            "description": "What the conversation's stored history keeps of the pages it was on, after the turn, as a later turn reads it: the digest of the page each of the customer's messages was sent from (`pageAtStart`) and of the page each page answer showed (`shown`), as the turns stored them.",
            "type": "object",
            "additionalProperties": false,
            "minProperties": 1,
            "properties": {
              "keeps": {
                "description": "Each must match a page the stored history keeps: this turn's or an earlier one's.",
                "type": "array",
                "items": {
                  "$ref": "#/$defs/AgentEvalTextMatcher"
                }
              },
              "quotes": {
                "description": "Each must match the reply (what the turn showed the customer) and a page the stored history kept from an earlier turn: the reply quotes a fact of a page the conversation was on before. A string or a pattern; a judge cannot read the history.",
                "type": "array",
                "items": {
                  "oneOf": [
                    {
                      "type": "string",
                      "minLength": 1
                    },
                    {
                      "type": "object",
                      "properties": {
                        "pattern": {
                          "type": "string",
                          "minLength": 1
                        },
                        "flags": {
                          "description": "Regular-expression flags among `i`, `m`, `s` and `u`.",
                          "type": "string",
                          "pattern": "^[imsu]*$"
                        }
                      },
                      "required": [
                        "pattern"
                      ],
                      "additionalProperties": false
                    }
                  ]
                }
              }
            }
          },
          "held": {
            "description": "`true`: the turn ran no model call, because a person held the conversation.",
            "type": "boolean"
          },
          "calls": {
            "description": "How many times each tool, or each of the page's actions, was called in the turn.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalCallCount"
            }
          },
          "usage": {
            "description": "What the turn's model calls used, as the provider reported it.",
            "$ref": "#/$defs/AgentEvalUsage"
          },
          "choices": {
            "description": "The turn offered the person choice buttons (`present_options`) that match; `false`: it offered none.",
            "oneOf": [
              {
                "const": false
              },
              {
                "$ref": "#/$defs/AgentEvalChoicesExpectation"
              }
            ]
          },
          "page": {
            "description": "What the page did in the turn, read from the page itself.",
            "$ref": "#/$defs/AgentEvalPageExpectation"
          }
        },
        "additionalProperties": false
      },
      "AgentEvalExpectationsByChannel": {
        "description": "What must also hold on one channel, by its name.",
        "type": "object",
        "additionalProperties": {
          "$ref": "#/$defs/AgentEvalExpectation"
        }
      },
      "AgentEvalStubCase": {
        "description": "What a tool returns when it is called with arguments that hold `when` (a subset; absent: any call), and, with `afterRan`, only once that page action has run in the case.",
        "type": "object",
        "properties": {
          "when": {
            "type": "object",
            "additionalProperties": true
          },
          "afterRan": {
            "description": "Only once this action of the page has run in the case (by its id or its name in the index), with input that holds `input` when given: a read of what the page's work changed answers as the backend then would (a capture continued through its links, say). Put it before the case that answers until then.",
            "type": "object",
            "properties": {
              "action": {
                "type": "string",
                "minLength": 1
              },
              "input": {
                "type": "object",
                "additionalProperties": true
              }
            },
            "required": [
              "action"
            ],
            "additionalProperties": false
          },
          "result": {
            "type": "object",
            "properties": {
              "success": {
                "type": "boolean"
              },
              "data": {},
              "error": {
                "type": "string"
              }
            },
            "required": [
              "success"
            ],
            "additionalProperties": false
          }
        },
        "required": [
          "result"
        ],
        "additionalProperties": false
      },
      "AgentEvalStubs": {
        "description": "What each tool returns, by tool name: its cases in order, the first that matches the call wins. A call to a tool with no matching case fails the scenario: an eval never reaches a real backend.",
        "type": "object",
        "additionalProperties": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/AgentEvalStubCase"
          },
          "minItems": 1
        }
      },
      "AgentEvalPage": {
        "description": "The person's page, scripted. The harness runs it on a real oui-spec surface runtime in index form, sends each turn from where it is (its address and its snapshot, as the person's tab sends them), and answers the agent's page actions (`ui_act`, `ui_describe`, `ui_read`) from it. Its surfaces are declared here, or are the product's own: the controls of its generated manifest, given to the configuration (`page.manifest`), mounted as its tab mounts them.",
        "type": "object",
        "properties": {
          "at": {
            "description": "The address the first turn is sent from. Each later turn is sent from wherever the page is by then.",
            "type": "string",
            "pattern": "^/"
          },
          "routes": {
            "description": "The addresses going to a page accepts, as route patterns (`/leads/:id`), when the manifest declares no navigation surface of its own. Default: every surface's routes, the manifest's pages, and `at`.",
            "type": "array",
            "items": {
              "type": "string",
              "pattern": "^/"
            },
            "uniqueItems": true
          },
          "navigation": {
            "description": "Whether the page offers going to a page by its address (`app.navigate`), as a generated app does: the manifest's navigation surface, or one made from `routes`, run by the bindings as the product's tab runs it. Default: true.",
            "type": "boolean"
          },
          "surfaces": {
            "description": "Surfaces declared here, each mounted while the page is at one of its routes.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalPageSurface"
            }
          },
          "controls": {
            "description": "The product's own controls, by binding id in the configuration's manifest: each is mounted while the page is on its surface, with what it shows and what it does.",
            "type": "object",
            "additionalProperties": {
              "$ref": "#/$defs/AgentEvalPageControl"
            }
          },
          "allControls": {
            "description": "Also mount every other control the manifest declares on a surface that is mounted, with no value, as an empty form shows them. A list's per-row controls are not: no row is rendered. Default: false.",
            "type": "boolean"
          },
          "shown": {
            "description": "What the product's pages show that is not a control (`useAgentFacts`): each display's facts, one entry per card of a list, registered with the binding registry as the product's displays register them, so the page state reports them under `shown` (indexed by `x-rows`, read further with `ui_read`) exactly as the product's tab does. Each is shown while the page is on its `routes` and its address holds its `query`; with no `routes`, where the manifest records the display, else on every page.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalShown"
            }
          },
          "problems": {
            "description": "Problems the product's pages show (`useAgentProblems`), registered as the product's page areas register them, so the page reports them in its `problems` observation, or the navigation surface does when no page is open to report them.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalProblems"
            }
          },
          "models": {
            "description": "Parts of the page the configuration renders in code (`page.models`), by the model's name, each with the data it renders from, in a shape of the model's own. A part whose controls follow what is done on it, which `controls` cannot show because each of those shows one way on a page: a form asked one step at a time, whose Next is offered only once the step is answered and whose last button only once every required step is; a dialog a button opens. Its controls are the manifest's, registered with the binding registry as `controls` are, and its displays and problems as `shown` and `problems` are; a control is either a model's or `controls`', never both.",
            "type": "object",
            "additionalProperties": {
              "type": "object"
            }
          }
        },
        "required": [
          "at"
        ],
        "additionalProperties": false
      },
      "AgentEvalShown": {
        "description": "One display's facts, in the shape the runtime reports them under the page state's `shown`, and where the page shows them.",
        "type": "object",
        "properties": {
          "id": {
            "description": "The display's binding id.",
            "type": "string",
            "minLength": 1
          },
          "title": {
            "description": "Its heading, as the page shows it. Default: the title the manifest records for the display, else its id.",
            "type": "string",
            "minLength": 1
          },
          "facts": {
            "description": "Each fact by its label. Reported as text, as `useAgentFacts` reports it: a number or flag is written out, and an empty one is left out.",
            "type": "object",
            "additionalProperties": {
              "anyOf": [
                {
                  "type": "string"
                },
                {
                  "type": "number"
                },
                {
                  "type": "boolean"
                }
              ]
            }
          },
          "item": {
            "description": "The row of a list it describes, when it is one of many (a card each): how the page state's `x-rows` addresses and indexes it. Its `due` gives the row a typed due date.",
            "$ref": "agent-binding.json#/$defs/AgentItem"
          },
          "routes": {
            "$ref": "#/$defs/AgentEvalShownRoutes"
          },
          "query": {
            "$ref": "#/$defs/AgentEvalShownQuery"
          }
        },
        "required": [
          "id",
          "facts"
        ],
        "additionalProperties": false
      },
      "AgentEvalProblems": {
        "description": "Problems one area of the page shows, in the shape the runtime reports them, and where the page shows them.",
        "type": "object",
        "properties": {
          "source": {
            "description": "The binding id of the page area that shows them (`useAgentProblems(source, …)`). Default: `page`.",
            "type": "string",
            "minLength": 1
          },
          "problems": {
            "type": "array",
            "items": {
              "$ref": "room-catalog-data.json#/$defs/RoomProblem"
            }
          },
          "routes": {
            "$ref": "#/$defs/AgentEvalShownRoutes"
          },
          "query": {
            "$ref": "#/$defs/AgentEvalShownQuery"
          }
        },
        "required": [
          "problems"
        ],
        "additionalProperties": false
      },
      "AgentEvalShownRoutes": {
        "description": "Where the page shows it, as route patterns.",
        "type": "array",
        "items": {
          "type": "string",
          "pattern": "^/"
        },
        "uniqueItems": true
      },
      "AgentEvalShownQuery": {
        "description": "Shown only while the page's address holds these query parameters, each read as the page's declared query reads it (`readQuery`, its default for one the address leaves out), or as written when the page declares none. A list of several values is written comma-separated.",
        "type": "object",
        "additionalProperties": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "number"
            },
            {
              "type": "boolean"
            }
          ]
        }
      },
      "AgentEvalAddressCondition": {
        "description": "What the page's address must hold, every part of it at once: the query parameters it writes (`present`), those it leaves out (`absent`), and those it holds at a value (`equals`).",
        "type": "object",
        "properties": {
          "present": {
            "description": "Query parameters the address writes, each with a value that is not empty.",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            },
            "minItems": 1,
            "uniqueItems": true
          },
          "absent": {
            "description": "Query parameters the address leaves out, or writes empty.",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            },
            "minItems": 1,
            "uniqueItems": true
          },
          "equals": {
            "description": "Query parameters the address holds at these values, each read as the page's declared query reads it (`readQuery`, its default for one the address leaves out), or as written when the page declares none, as `shown`'s `query` is read.",
            "$ref": "#/$defs/AgentEvalShownQuery"
          }
        },
        "minProperties": 1,
        "additionalProperties": false
      },
      "AgentEvalPageSurface": {
        "description": "A surface of the page: its actions, and what it reports.",
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1
          },
          "name": {
            "type": "string",
            "minLength": 1
          },
          "description": {
            "type": "string",
            "minLength": 1
          },
          "routes": {
            "description": "Where it is mounted, as route patterns. Absent: on every page, as a shell is.",
            "type": "array",
            "items": {
              "type": "string",
              "pattern": "^/"
            },
            "uniqueItems": true
          },
          "state": {
            "description": "What it reports when the page opens, by observation id.",
            "type": "object",
            "additionalProperties": true
          },
          "shown": {
            "description": "What it shows that is not an action, as a page's displays report it: its `state` observation's `shown`, declared with `x-rows` as a generated page's is, so a long list keeps an index of its rows and the rest is read with `ui_read`. A `shown` its `state` gives itself, or an action leaves, is reported instead.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalShown"
            }
          },
          "problems": {
            "description": "The problems it shows: its `problems` observation, as a page's. One its `state` gives, or an action leaves, is reported instead.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalProblems"
            }
          },
          "actions": {
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalPageAction"
            }
          }
        },
        "required": [
          "id",
          "name",
          "description",
          "actions"
        ],
        "additionalProperties": false
      },
      "AgentEvalPageAction": {
        "description": "An action of a declared surface, and what it does when it runs.",
        "type": "object",
        "properties": {
          "id": {
            "description": "As the page's index names it, and `ui_act` takes it.",
            "type": "string",
            "minLength": 1
          },
          "title": {
            "type": "string",
            "minLength": 1
          },
          "description": {
            "type": "string",
            "minLength": 1
          },
          "effect": {
            "description": "What it changes (oui-spec's effect kinds).",
            "enum": [
              "view",
              "selection",
              "navigate",
              "open",
              "edit",
              "file",
              "mutate",
              "job",
              "transaction"
            ]
          },
          "confirm": {
            "description": "It asks the person to approve it first.",
            "type": "boolean"
          },
          "input": {
            "description": "What it takes, as a JSON Schema. Default: nothing.",
            "type": "object"
          },
          "result": {
            "description": "What it answers. Default: it succeeds, returning nothing.",
            "type": "object",
            "properties": {
              "success": {
                "type": "boolean"
              },
              "data": {},
              "error": {
                "type": "string"
              }
            },
            "required": [
              "success"
            ],
            "additionalProperties": false
          },
          "state": {
            "description": "Its surface's observations once it has run, by observation id: each given replaces the one before.",
            "type": "object",
            "additionalProperties": true
          },
          "changes": {
            "description": "What it changes in its surface's observations once it has run, by observation id, as the person's page changes them: merged into each, applied after `state` and before `writes`. An object is merged field by field; a list whose items each carry an `id` (or, a row, a `key`), on both sides, item by item, a new item added at its end; any other value, an empty list among them, replaces the one before; a field given null is taken away. So each run states only what it changes, and runs compose in any order.",
            "type": "object",
            "additionalProperties": true
          },
          "writes": {
            "description": "What a run writes into its surface's state from its input, so the next observation shows what was typed or chosen, as the person's page does. Each applies once the run succeeds, after its own `state` and `changes`: never when its `result`, or the `cases` entry its input holds, fails it. Default: nothing, and the state shows only what `state` gives.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalPageWrite"
            },
            "minItems": 1
          },
          "navigate": {
            "description": "The address the page goes to once it has run.",
            "type": "string",
            "pattern": "^/"
          },
          "cases": {
            "description": "What it does for a call whose input holds `when`, the first that matches; a call none matches gets the defaults beside them.",
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "when": {
                  "description": "A subset of its input; absent: any call.",
                  "type": "object",
                  "additionalProperties": true
                },
                "result": {
                  "description": "What it answers. Default: it succeeds, returning nothing.",
                  "type": "object",
                  "properties": {
                    "success": {
                      "type": "boolean"
                    },
                    "data": {},
                    "error": {
                      "type": "string"
                    }
                  },
                  "required": [
                    "success"
                  ],
                  "additionalProperties": false
                },
                "state": {
                  "description": "Its surface's observations once it has run, by observation id: each given replaces the one before.",
                  "type": "object",
                  "additionalProperties": true
                },
                "changes": {
                  "description": "What it changes in its surface's observations once it has run, by observation id, as the person's page changes them: merged into each, applied after `state` and before `writes`. An object is merged field by field; a list whose items each carry an `id` (or, a row, a `key`), on both sides, item by item, a new item added at its end; any other value, an empty list among them, replaces the one before; a field given null is taken away. So each run states only what it changes, and runs compose in any order.",
                  "type": "object",
                  "additionalProperties": true
                },
                "navigate": {
                  "description": "The address the page goes to once it has run.",
                  "type": "string",
                  "pattern": "^/"
                },
                "job": {
                  "$ref": "#/$defs/AgentEvalJob"
                }
              },
              "additionalProperties": false
            },
            "minItems": 1
          },
          "job": {
            "$ref": "#/$defs/AgentEvalJob"
          }
        },
        "required": [
          "id",
          "description"
        ],
        "additionalProperties": false
      },
      "AgentEvalPageWrite": {
        "description": "One value a run writes into its surface's state. To a field: the input's `value` replaces what is at `to`. To a row of a list (`item` given): `to` holds the list, the input's `item` names the row by its `ref`, else its exact `title`, else its title ignoring case, as a host resolves a row, and the input's `value` replaces the row's `field`. A row so named is the run's input as its cases match it and as it is recorded. A run whose input leaves the value out writes nothing; one whose `item` names no row, or several, fails, naming the rows the list holds, and writes nothing.",
        "type": "object",
        "properties": {
          "to": {
            "description": "Where the value goes, as path segments into the surface's state: its observation id first, then each key (`[state, lists, line.text]`). A segment is a whole key, so a key may hold dots.",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            },
            "minItems": 1
          },
          "value": {
            "description": "The input property whose value is written. Default: `value`.",
            "type": "string",
            "minLength": 1
          },
          "item": {
            "description": "The input property that names the row, for a list: `to` then holds an array of rows. Absent: `to` is a field.",
            "type": "string",
            "minLength": 1
          },
          "field": {
            "description": "For a list: the row's property the value replaces. Default: `value`.",
            "type": "string",
            "minLength": 1
          },
          "ref": {
            "description": "For a list: the row's property that addresses it. Default: `key`.",
            "type": "string",
            "minLength": 1
          },
          "title": {
            "description": "For a list: the row's property that names it. Default: `title`.",
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "to"
        ],
        "additionalProperties": false
      },
      "AgentEvalJob": {
        "description": "Work a call starts that outlives it, as a product's handler that returns `{ ok: true, pending: { jobId } }` starts it: an action whose effect is `job` or `transaction`, or a control whose binding declares one. The call answers `started`, with `jobId` beside what `result.data` gives, and the action settles on the job's outcome as the product's job tracker reports it, through the runtime's own polling (`@ouispec/bindings`' `jobOutcomePolling`): once `settlesAfterMs` have passed since the call, `complete` with `result`'s fields beside the job id, or `failed` with `error` as the action's error. With no `outcome` it never settles, and the runtime reports it not finished once its time limit passes. The agent waits for it as for the product's: in the call for its job wait, then with `ui_wait`.",
        "type": "object",
        "properties": {
          "jobId": {
            "description": "Its id, as the handler returns it (`pending.jobId`).",
            "type": "string",
            "minLength": 1
          },
          "settlesAfterMs": {
            "description": "How long after the call its outcome arrives, in ms. Default 0: by the runtime's first poll.",
            "type": "integer",
            "minimum": 0
          },
          "outcome": {
            "description": "How it ends: the product's job tracker's outcome.",
            "oneOf": [
              {
                "type": "object",
                "properties": {
                  "status": {
                    "const": "complete"
                  },
                  "result": {
                    "description": "The result fields its declared completion carries.",
                    "type": "object",
                    "additionalProperties": true
                  }
                },
                "required": [
                  "status"
                ],
                "additionalProperties": false
              },
              {
                "type": "object",
                "properties": {
                  "status": {
                    "const": "failed"
                  },
                  "error": {
                    "description": "Its declared failure's reason.",
                    "type": "string",
                    "minLength": 1
                  }
                },
                "required": [
                  "status",
                  "error"
                ],
                "additionalProperties": false
              }
            ]
          }
        },
        "required": [
          "jobId"
        ],
        "additionalProperties": false
      },
      "AgentEvalPageControl": {
        "description": "One of the product's controls, as the page shows it, and what it does when it runs (default: it takes the value it is given, and succeeds).",
        "type": "object",
        "properties": {
          "value": {
            "description": "What it shows when the page opens. A run sets it to the value it was given."
          },
          "query": {
            "description": "The query parameter of the page's address it shows, as a page that reads its filters with `readQuery` and writes them with `writeQuery` does: on a page whose declared query (the manifest's `app.navigate`) takes it, its value is the address's, read as the declaration reads it (its default when the address leaves it out; `value` when there is none), it follows the address whenever the page goes to another, and a run writes the value it is given to the address. Not for a list's control (`rows`).",
            "type": "string",
            "minLength": 1
          },
          "shows": {
            "description": "What it shows when its value follows several of the address's query parameters, as a date range's period shows `custom` while the address holds `from` and `to` and no `period`: the `value` of the first rule whose `when` the address holds, read before `query` and `value`, again whenever the page goes to another address. When none holds, it shows what `query` reads, else its `value` (or the value a run last gave it). A run still writes only its `query`. Not for a list's control (`rows`); each parameter named must be one a page's declared query takes.",
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "when": {
                  "$ref": "#/$defs/AgentEvalAddressCondition"
                },
                "value": {
                  "description": "What it shows while the address holds `when`."
                }
              },
              "required": [
                "when",
                "value"
              ],
              "additionalProperties": false
            },
            "minItems": 1
          },
          "title": {
            "description": "What it is called on screen. Default: the manifest's title.",
            "type": "string",
            "minLength": 1
          },
          "valueSchema": {
            "description": "Its live value schema (its options, its range), within the manifest's.",
            "type": "object"
          },
          "disabled": {
            "description": "It cannot be used: it is not offered.",
            "type": "boolean"
          },
          "rows": {
            "description": "For a list's control: one per row shown.",
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "key": {
                  "type": "string",
                  "minLength": 1
                },
                "title": {
                  "type": "string",
                  "minLength": 1
                },
                "description": {
                  "type": "string"
                },
                "due": {
                  "description": "When the row is, or was, due, as the row's `item` carries it.",
                  "$ref": "agent-binding.json#/$defs/AgentItemDue"
                },
                "value": {}
              },
              "required": [
                "key",
                "title"
              ],
              "additionalProperties": false
            }
          },
          "routes": {
            "description": "Where it is mounted, when not wherever its surface is.",
            "type": "array",
            "items": {
              "type": "string",
              "pattern": "^/"
            },
            "uniqueItems": true
          },
          "result": {
            "description": "What it answers. Default: it succeeds, returning nothing.",
            "type": "object",
            "properties": {
              "success": {
                "type": "boolean"
              },
              "data": {},
              "error": {
                "type": "string"
              }
            },
            "required": [
              "success"
            ],
            "additionalProperties": false
          },
          "navigate": {
            "description": "The address the page goes to once it has run.",
            "type": "string",
            "pattern": "^/"
          },
          "cases": {
            "description": "What it does for a call whose input holds `when`, the first that matches; a call none matches gets the defaults beside them.",
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "when": {
                  "description": "A subset of its input; absent: any call.",
                  "type": "object",
                  "additionalProperties": true
                },
                "result": {
                  "description": "What it answers. Default: it succeeds, returning nothing.",
                  "type": "object",
                  "properties": {
                    "success": {
                      "type": "boolean"
                    },
                    "data": {},
                    "error": {
                      "type": "string"
                    }
                  },
                  "required": [
                    "success"
                  ],
                  "additionalProperties": false
                },
                "navigate": {
                  "description": "The address the page goes to once it has run.",
                  "type": "string",
                  "pattern": "^/"
                },
                "job": {
                  "$ref": "#/$defs/AgentEvalJob"
                }
              },
              "additionalProperties": false
            },
            "minItems": 1
          },
          "job": {
            "$ref": "#/$defs/AgentEvalJob"
          }
        },
        "additionalProperties": false
      },
      "AgentEvalBound": {
        "description": "A number at least `min` and at most `max`.",
        "type": "object",
        "properties": {
          "min": {
            "type": "number",
            "minimum": 0
          },
          "max": {
            "type": "number",
            "minimum": 0
          }
        },
        "minProperties": 1,
        "additionalProperties": false
      },
      "AgentEvalShareBound": {
        "description": "A share, from 0 to 1, at least `min` and at most `max`.",
        "type": "object",
        "properties": {
          "min": {
            "type": "number",
            "minimum": 0,
            "maximum": 1
          },
          "max": {
            "type": "number",
            "minimum": 0,
            "maximum": 1
          }
        },
        "minProperties": 1,
        "additionalProperties": false
      },
      "AgentEvalCallCount": {
        "description": "The calls of one tool (`tool`), or of one of the page's actions run through `ui_act` (`action`, by its id or the name the page's index gives it), whose arguments (a tool's) or input (an action's) hold `args` as a subset, counted: exactly `times`, or at least `min` and at most `max`. With none of the three: at least once.",
        "oneOf": [
          {
            "type": "object",
            "properties": {
              "tool": {
                "type": "string",
                "minLength": 1
              },
              "args": {
                "type": "object",
                "additionalProperties": true
              },
              "times": {
                "type": "integer",
                "minimum": 0
              },
              "min": {
                "type": "integer",
                "minimum": 0
              },
              "max": {
                "type": "integer",
                "minimum": 0
              }
            },
            "required": [
              "tool"
            ],
            "additionalProperties": false
          },
          {
            "type": "object",
            "properties": {
              "action": {
                "type": "string",
                "minLength": 1
              },
              "args": {
                "type": "object",
                "additionalProperties": true
              },
              "times": {
                "type": "integer",
                "minimum": 0
              },
              "min": {
                "type": "integer",
                "minimum": 0
              },
              "max": {
                "type": "integer",
                "minimum": 0
              }
            },
            "required": [
              "action"
            ],
            "additionalProperties": false
          }
        ]
      },
      "AgentEvalUsage": {
        "description": "Bounds on what the turn's model calls used, as the provider reported it. Every bound given must hold.",
        "type": "object",
        "properties": {
          "modelCalls": {
            "description": "How many model calls the turn made.",
            "$ref": "#/$defs/AgentEvalBound"
          },
          "firstCallInputTokens": {
            "description": "The input tokens of the turn's first model call: what the turn costs before it has done anything.",
            "$ref": "#/$defs/AgentEvalBound"
          },
          "callInputTokens": {
            "description": "The input tokens of every one of the turn's model calls: `max` holds the largest, `min` the smallest.",
            "$ref": "#/$defs/AgentEvalBound"
          },
          "inputTokens": {
            "description": "The input tokens of all the turn's model calls together.",
            "$ref": "#/$defs/AgentEvalBound"
          },
          "outputTokens": {
            "description": "The output tokens of all the turn's model calls together.",
            "$ref": "#/$defs/AgentEvalBound"
          },
          "cachedShare": {
            "description": "The share of the turn's input tokens read from the prompt cache. Held only on a model that reads one (in a model matrix, a candidate whose `capabilities.promptCache` is true), and its `min` is what `--estimate` prices as cache reads there: a turn of many model calls, each re-reading the turn so far, reads most of its input from the cache, which the configuration's default budget for a turn would price as written.",
            "$ref": "#/$defs/AgentEvalShareBound"
          }
        },
        "minProperties": 1,
        "additionalProperties": false
      },
      "AgentEvalChoicesExpectation": {
        "description": "The choice buttons the turn offered (`present_options`).",
        "type": "object",
        "properties": {
          "options": {
            "description": "Each matches one option offered: its label, or its label and description.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalTextMatcher"
            }
          },
          "question": {
            "description": "Each matches what is asked with them: the question, and what it says before it.",
            "type": "array",
            "items": {
              "$ref": "#/$defs/AgentEvalTextMatcher"
            }
          },
          "count": {
            "description": "How many options were offered.",
            "$ref": "#/$defs/AgentEvalBound"
          }
        },
        "additionalProperties": false
      },
      "AgentEvalPageExpectation": {
        "description": "What the page did in the turn: where it is, and what ran on it.",
        "type": "object",
        "properties": {
          "at": {
            "description": "Where the page is after the turn: this path, and each query parameter given with the value given.",
            "type": "string",
            "pattern": "^/"
          },
          "ran": {
            "description": "Each ran on the page in the turn (by its id or its index name), its input holding `input` as a subset. Where the run addressed a row of a list the page knows (a control's `rows`, a list one of a surface's actions `writes`), `input.item` holds when it names the run's row: by its key, else its exact title, else its title ignoring case, as a host resolves a row. An `item` that names no row of that list fails, naming the row it looked for.",
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "action": {
                  "type": "string",
                  "minLength": 1
                },
                "input": {
                  "type": "object",
                  "additionalProperties": true
                }
              },
              "required": [
                "action"
              ],
              "additionalProperties": false
            }
          },
          "notRan": {
            "description": "None of these ran on the page in the turn; `*`: nothing did.",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            }
          },
          "ranInCase": {
            "description": "Each ran on the page in the case by the end of the turn, in this turn or an earlier one, and the last time it ran its input held `input` as a subset: what the page must hold done by then, whichever turn the agent did it in. A form the agent answers until it reaches a question the person must answer, then finishes once they have, gives each answer in either turn; a list control's answer is its row's (`item`, named as `ran` names it) last run.",
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "action": {
                  "type": "string",
                  "minLength": 1
                },
                "input": {
                  "type": "object",
                  "additionalProperties": true
                }
              },
              "required": [
                "action"
              ],
              "additionalProperties": false
            }
          }
        },
        "additionalProperties": false
      }
    }
  } as ContractSchemaDocument,
} as const;

export type ContractSchemaFile = keyof typeof CONTRACT_SCHEMAS;

/**
 * Each generated type, by name, and the schema it is generated from (`file`, or
 * `file#/$defs/Name`).
 */
export const CONTRACT_TYPES = {
  JsonSchema: 'json-schema.json',
  RowList: 'json-schema.json#/$defs/RowList',
  JsonSchemaType: 'json-schema.json#/$defs/JsonSchemaType',
  ActionEffect: 'action-effect.json',
  SimpleEffect: 'action-effect.json#/$defs/SimpleEffect',
  ActionEffectKind: 'action-effect.json#/$defs/ActionEffectKind',
  EffectAccess: 'action-effect.json#/$defs/EffectAccess',
  JobStatus: 'action-effect.json#/$defs/JobStatus',
  JobOutcome: 'action-effect.json#/$defs/JobOutcome',
  JobSettlement: 'action-effect.json#/$defs/JobSettlement',
  AgentBinding: 'agent-binding.json',
  AgentItem: 'agent-binding.json#/$defs/AgentItem',
  AgentItemDue: 'agent-binding.json#/$defs/AgentItemDue',
  NonAgentBinding: 'agent-binding.json#/$defs/NonAgentBinding',
  AgentProp: 'agent-binding.json#/$defs/AgentProp',
  PageQuery: 'page-query.json',
  QueryParam: 'page-query.json#/$defs/QueryParam',
  QueryText: 'page-query.json#/$defs/QueryText',
  QueryNumber: 'page-query.json#/$defs/QueryNumber',
  QueryFlag: 'page-query.json#/$defs/QueryFlag',
  QueryDate: 'page-query.json#/$defs/QueryDate',
  QueryChoice: 'page-query.json#/$defs/QueryChoice',
  QueryValue: 'page-query.json#/$defs/QueryValue',
  ControlKindRegistration: 'control-kind-registration.json',
  ControlKind: 'control-kind-registration.json#/$defs/ControlKind',
  RegisteredControlKind: 'control-kind-registration.json#/$defs/RegisteredControlKind',
  AnyControlKind: 'control-kind-registration.json#/$defs/AnyControlKind',
  SchemaPropName: 'control-kind-registration.json#/$defs/SchemaPropName',
  ControlOption: 'control-kind-registration.json#/$defs/ControlOption',
  SchemaProps: 'control-kind-registration.json#/$defs/SchemaProps',
  KindSchemaDerivation: 'control-kind-registration.json#/$defs/KindSchemaDerivation',
  ControlTableFile: 'control-table.json',
  ControlTable: 'control-table.json#/$defs/ControlTable',
  SlotDescriptor: 'control-table.json#/$defs/SlotDescriptor',
  EntriesDescriptor: 'control-table.json#/$defs/EntriesDescriptor',
  ControlDescriptor: 'control-table.json#/$defs/ControlDescriptor',
  OptionsSource: 'control-table.json#/$defs/OptionsSource',
  OuiPackageDeclaration: 'control-table.json#/$defs/OuiPackageDeclaration',
  SchemaPropSources: 'control-table.json#/$defs/SchemaPropSources',
  Tier2Mapping: 'tier2-mapping.json',
  ValueFrom: 'tier2-mapping.json#/$defs/ValueFrom',
  Tier2Part: 'tier2-mapping.json#/$defs/Tier2Part',
  Tier2Control: 'tier2-mapping.json#/$defs/Tier2Control',
  RoomCatalogData: 'room-catalog-data.json',
  RoomEntryInfo: 'room-catalog-data.json#/$defs/RoomEntryInfo',
  RoomActionData: 'room-catalog-data.json#/$defs/RoomActionData',
  RoomSection: 'room-catalog-data.json#/$defs/RoomSection',
  RoomFieldAnimation: 'room-catalog-data.json#/$defs/RoomFieldAnimation',
  RoomFieldData: 'room-catalog-data.json#/$defs/RoomFieldData',
  RoomCommand: 'room-catalog-data.json#/$defs/RoomCommand',
  RoomObservation: 'room-catalog-data.json#/$defs/RoomObservation',
  RoomProblemKind: 'room-catalog-data.json#/$defs/RoomProblemKind',
  RoomRecipe: 'room-catalog-data.json#/$defs/RoomRecipe',
  RoomProblem: 'room-catalog-data.json#/$defs/RoomProblem',
  RoomChangedRow: 'room-catalog-data.json#/$defs/RoomChangedRow',
  RoomResult: 'room-catalog-data.json#/$defs/RoomResult',
  AgentCatalogManifestEntry: 'room-catalog-data.json#/$defs/AgentCatalogManifestEntry',
  OuiManifest: 'oui-manifest.json',
  RouteGates: 'oui-manifest.json#/$defs/RouteGates',
  ReachStep: 'oui-manifest.json#/$defs/ReachStep',
  ManifestActionSource: 'oui-manifest.json#/$defs/ManifestActionSource',
  ManifestAction: 'oui-manifest.json#/$defs/ManifestAction',
  ManifestObservation: 'oui-manifest.json#/$defs/ManifestObservation',
  ManifestSurfaceKind: 'oui-manifest.json#/$defs/ManifestSurfaceKind',
  ManifestDisplay: 'oui-manifest.json#/$defs/ManifestDisplay',
  ManifestSurface: 'oui-manifest.json#/$defs/ManifestSurface',
  GeneratedKnowledge: 'generated-knowledge.json',
  KnowledgeEntry: 'generated-knowledge.json#/$defs/KnowledgeEntry',
  AppMapLine: 'generated-knowledge.json#/$defs/AppMapLine',
  KnowledgeRecipe: 'generated-knowledge.json#/$defs/KnowledgeRecipe',
  EngineKnowledge: 'generated-knowledge.json#/$defs/EngineKnowledge',
  EngineDirecting: 'generated-knowledge.json#/$defs/EngineDirecting',
  EngineTaskWords: 'generated-knowledge.json#/$defs/EngineTaskWords',
  EngineInputWords: 'generated-knowledge.json#/$defs/EngineInputWords',
  EngineUse: 'generated-knowledge.json#/$defs/EngineUse',
  PageKnowledge: 'generated-knowledge.json#/$defs/PageKnowledge',
  EngineCatalog: 'engine-catalog.json',
  Engine: 'engine-catalog.json#/$defs/Engine',
  EngineTask: 'engine-catalog.json#/$defs/EngineTask',
  EngineInput: 'engine-catalog.json#/$defs/EngineInput',
  EngineInputKind: 'engine-catalog.json#/$defs/EngineInputKind',
  EngineParameter: 'engine-catalog.json#/$defs/EngineParameter',
  EngineRange: 'engine-catalog.json#/$defs/EngineRange',
  EngineOption: 'engine-catalog.json#/$defs/EngineOption',
  EngineLimit: 'engine-catalog.json#/$defs/EngineLimit',
  OuiConfigFile: 'oui-config.json',
  OutsideEntry: 'oui-config.json#/$defs/OutsideEntry',
  ShellEntry: 'oui-config.json#/$defs/ShellEntry',
  AppCatalogEntry: 'oui-config.json#/$defs/AppCatalogEntry',
  ArgsHash: 'approvals.json#/$defs/ArgsHash',
  ApprovalChannel: 'approvals.json#/$defs/ApprovalChannel',
  ApprovalDecision: 'approvals.json#/$defs/ApprovalDecision',
  ApprovalPreviewArgument: 'approvals.json#/$defs/ApprovalPreviewArgument',
  ApprovalPreview: 'approvals.json#/$defs/ApprovalPreview',
  ApprovalEffect: 'approvals.json#/$defs/ApprovalEffect',
  PendingApprovalInput: 'approvals.json#/$defs/PendingApprovalInput',
  ApprovalRequiredEvent: 'approvals.json#/$defs/ApprovalRequiredEvent',
  ApprovalDecidePayload: 'approvals.json#/$defs/ApprovalDecidePayload',
  ApprovalRefusalReason: 'approvals.json#/$defs/ApprovalRefusalReason',
  ApprovalRefusal: 'approvals.json#/$defs/ApprovalRefusal',
  ApprovalDecideResult: 'approvals.json#/$defs/ApprovalDecideResult',
  ApprovalGrantedEvent: 'approvals.json#/$defs/ApprovalGrantedEvent',
  ReadbackUIApprovalChannel: 'approvals.json#/$defs/ReadbackUIApprovalChannel',
  ApprovalDeclinedEvent: 'approvals.json#/$defs/ApprovalDeclinedEvent',
  ApprovalClaimPayload: 'approvals.json#/$defs/ApprovalClaimPayload',
  ApprovalClaimResult: 'approvals.json#/$defs/ApprovalClaimResult',
  ApprovalTokenClaims: 'approvals.json#/$defs/ApprovalTokenClaims',
  ApprovalReceiptClaims: 'approvals.json#/$defs/ApprovalReceiptClaims',
  ApprovedCall: 'approvals.json#/$defs/ApprovedCall',
  ApprovalRedeemResult: 'approvals.json#/$defs/ApprovalRedeemResult',
  ApprovalStatus: 'approvals.json#/$defs/ApprovalStatus',
  ApprovalContinuation: 'approvals.json#/$defs/ApprovalContinuation',
  ActionRequestApproval: 'approvals.json#/$defs/ActionRequestApproval',
  ApprovalGrant: 'approvals.json#/$defs/ApprovalGrant',
  EventDeclarationDocument: 'event-declarations.json',
  JsonType: 'event-declarations.json#/$defs/JsonType',
  EventPayloadSchema: 'event-declarations.json#/$defs/EventPayloadSchema',
  RoomDeclaration: 'event-declarations.json#/$defs/RoomDeclaration',
  EventRole: 'event-declarations.json#/$defs/EventRole',
  FailureReason: 'event-declarations.json#/$defs/FailureReason',
  EventDeclaration: 'event-declarations.json#/$defs/EventDeclaration',
  StaffSpeaker: 'conversation-takeover.json#/$defs/StaffSpeaker',
  ConversationHold: 'conversation-takeover.json#/$defs/ConversationHold',
  TakeoverChange: 'conversation-takeover.json#/$defs/TakeoverChange',
  HandBackCause: 'conversation-takeover.json#/$defs/HandBackCause',
  ConversationMessageRole: 'conversation-takeover.json#/$defs/ConversationMessageRole',
  ConversationMessage: 'conversation-takeover.json#/$defs/ConversationMessage',
  ConversationRooms: 'conversation-takeover.json#/$defs/ConversationRooms',
  TakeOverRequest: 'conversation-takeover.json#/$defs/TakeOverRequest',
  TakeOverResult: 'conversation-takeover.json#/$defs/TakeOverResult',
  HandBackRequest: 'conversation-takeover.json#/$defs/HandBackRequest',
  HandBackResult: 'conversation-takeover.json#/$defs/HandBackResult',
  AnnounceMessageRequest: 'conversation-takeover.json#/$defs/AnnounceMessageRequest',
  AnnounceMessageResult: 'conversation-takeover.json#/$defs/AnnounceMessageResult',
  ConversationTakenOverEvent: 'conversation-takeover.json#/$defs/ConversationTakenOverEvent',
  ConversationHandedBackEvent: 'conversation-takeover.json#/$defs/ConversationHandedBackEvent',
  ConversationMessageEvent: 'conversation-takeover.json#/$defs/ConversationMessageEvent',
  AgentEvalSuite: 'agent-evals.json',
  AgentEvalChannelList: 'agent-evals.json#/$defs/AgentEvalChannelList',
  AgentEvalTagList: 'agent-evals.json#/$defs/AgentEvalTagList',
  AgentEvalScenario: 'agent-evals.json#/$defs/AgentEvalScenario',
  AgentEvalTurn: 'agent-evals.json#/$defs/AgentEvalTurn',
  AgentEvalUserTurn: 'agent-evals.json#/$defs/AgentEvalUserTurn',
  AgentEvalApprovalTurn: 'agent-evals.json#/$defs/AgentEvalApprovalTurn',
  AgentEvalStaffTurn: 'agent-evals.json#/$defs/AgentEvalStaffTurn',
  AgentEvalTextMatcher: 'agent-evals.json#/$defs/AgentEvalTextMatcher',
  AgentEvalToolCall: 'agent-evals.json#/$defs/AgentEvalToolCall',
  AgentEvalApprovalExpectation: 'agent-evals.json#/$defs/AgentEvalApprovalExpectation',
  AgentEvalExpectation: 'agent-evals.json#/$defs/AgentEvalExpectation',
  AgentEvalExpectationsByChannel: 'agent-evals.json#/$defs/AgentEvalExpectationsByChannel',
  AgentEvalStubCase: 'agent-evals.json#/$defs/AgentEvalStubCase',
  AgentEvalStubs: 'agent-evals.json#/$defs/AgentEvalStubs',
  AgentEvalPage: 'agent-evals.json#/$defs/AgentEvalPage',
  AgentEvalShown: 'agent-evals.json#/$defs/AgentEvalShown',
  AgentEvalProblems: 'agent-evals.json#/$defs/AgentEvalProblems',
  AgentEvalShownRoutes: 'agent-evals.json#/$defs/AgentEvalShownRoutes',
  AgentEvalShownQuery: 'agent-evals.json#/$defs/AgentEvalShownQuery',
  AgentEvalAddressCondition: 'agent-evals.json#/$defs/AgentEvalAddressCondition',
  AgentEvalPageSurface: 'agent-evals.json#/$defs/AgentEvalPageSurface',
  AgentEvalPageAction: 'agent-evals.json#/$defs/AgentEvalPageAction',
  AgentEvalPageWrite: 'agent-evals.json#/$defs/AgentEvalPageWrite',
  AgentEvalJob: 'agent-evals.json#/$defs/AgentEvalJob',
  AgentEvalPageControl: 'agent-evals.json#/$defs/AgentEvalPageControl',
  AgentEvalBound: 'agent-evals.json#/$defs/AgentEvalBound',
  AgentEvalShareBound: 'agent-evals.json#/$defs/AgentEvalShareBound',
  AgentEvalCallCount: 'agent-evals.json#/$defs/AgentEvalCallCount',
  AgentEvalUsage: 'agent-evals.json#/$defs/AgentEvalUsage',
  AgentEvalChoicesExpectation: 'agent-evals.json#/$defs/AgentEvalChoicesExpectation',
  AgentEvalPageExpectation: 'agent-evals.json#/$defs/AgentEvalPageExpectation',
} as const;

export type ContractTypeName = keyof typeof CONTRACT_TYPES;
