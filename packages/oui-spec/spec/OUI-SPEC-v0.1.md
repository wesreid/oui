# OUI Specification

**Version:** 0.1.0  
**Status:** Draft  
**Date:** 2026-07-27  
**Authors:** Closure Studio

---

## Abstract

This document defines the **Open UI Specification (OUI)** — a machine-readable contract that allows any user interface application to declare a semantic control surface for consumption by AI agent runtimes. OUI enables agents to discover, understand, and invoke application capabilities through typed, structured interactions rather than brittle visual or DOM-based approaches.

---

## Table of Contents

1. [Introduction](#1-introduction)
2. [Terminology](#2-terminology)
3. [Surface Object](#3-surface-object)
4. [Action Object](#4-action-object)
5. [Observation Object](#5-observation-object)
6. [Activation Object](#6-activation-object)
7. [Protocol](#7-protocol)
8. [Transport Layer](#8-transport-layer)
9. [Security Considerations](#9-security-considerations)
10. [Conformance](#10-conformance)

---

## 1. Introduction

### 1.1 Purpose

OUI defines a standard interface through which AI agents can programmatically control user interfaces. It replaces fragile vision-based or DOM-scraping approaches with an application-declared, typed, semantic contract.

An application that implements OUI declares:

- **What it can do** (Actions)
- **What state is observable** (Observations)
- **When capabilities are available** (Activation)

An agent runtime that consumes OUI:

- **Discovers** available capabilities at runtime
- **Invokes** typed operations and receives structured results
- **Observes** application state changes in real-time

### 1.2 Problem Statement

Current approaches for AI agents to interact with user interfaces are fundamentally unreliable:

| Approach                  | Failure Mode                                                  |
| ------------------------- | ------------------------------------------------------------- |
| Screenshot + Vision Model | Breaks on theme changes, responsive layouts, overlays         |
| DOM Scraping              | Breaks on framework updates, CSS refactors, dynamic rendering |
| Coordinate Clicking       | Breaks on window resize, scroll position, element reflow      |
| Accessibility Tree        | Incomplete for custom components, missing semantics           |

All of these approaches attempt to **infer** application capabilities from implementation details. OUI inverts this: the application **declares** its capabilities explicitly.

### 1.3 Relationship to OpenAPI

OUI is the UI-side complement to the [OpenAPI Specification](https://spec.openapis.org/oas/latest.html):

```
OpenAPI Spec  + HTTP Server  = any client can consume the API
OUI Manifest  + UI App       = any agent can control the UI
```

| Dimension    | OpenAPI                          | OUI                                                      |
| ------------ | -------------------------------- | -------------------------------------------------------- |
| Describes    | HTTP endpoints                   | UI capabilities                                          |
| Consumer     | HTTP clients                     | Agent runtimes                                           |
| Transport    | HTTP request/response            | Protocol events (WebSocket, postMessage, etc.)           |
| Discovery    | Static spec document (JSON/YAML) | Dynamic registration (surfaces appear/disappear)         |
| Statefulness | Stateless (per-request)          | Stateful (observations persist, surfaces have lifecycle) |

An application MAY expose both an OpenAPI spec for its REST API and an OUI manifest for its UI. These serve different consumers: programmatic API clients vs. interactive agent runtimes.

### 1.4 Design Principles

1. **App-declared, not inferred.** The application explicitly states what it supports.
2. **Semantic, not structural.** Actions are named operations, not DOM paths.
3. **Typed end-to-end.** Inputs and outputs conform to JSON Schema.
4. **Bidirectional.** Actions return structured results; agents know what happened.
5. **Framework-agnostic.** Works with any UI technology that can declare actions and handle invocations.
6. **Consent-based.** The application controls what is exposed to agents.
7. **Observable.** Agents read structured state, not pixels.
8. **Composable.** Multiple surfaces coexist; complex apps expose many surfaces.

### 1.5 Notational Conventions

The key words "MUST", "MUST NOT", "REQUIRED", "SHALL", "SHALL NOT", "SHOULD", "SHOULD NOT", "RECOMMENDED", "MAY", and "OPTIONAL" in this document are to be interpreted as described in [RFC 2119](https://www.ietf.org/rfc/rfc2119.txt).

Field types reference [JSON Schema Draft 2020-12](https://json-schema.org/draft/2020-12/json-schema-core.html). All schemas in this specification are expressed as JSON Schema unless otherwise noted.

---

## 2. Terminology

| Term               | Definition                                                                                                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Surface**        | A controllable boundary within an application that declares a set of actions and observations. Represents a cohesive unit of functionality (e.g., a page, a feature, a component) that an agent can interact with. |
| **Action**         | A single, named operation that an agent can invoke on a surface. Has typed input parameters and a typed return value. Becomes a "tool" in the agent runtime's tool set.                                            |
| **Observation**    | A piece of application state that the agent can read. Observations are pushed to the agent when state changes, providing situational awareness without screenshots.                                                |
| **Manifest**       | The serializable, schema-only representation of a surface — its metadata, actions (without handlers), and observations. This is what crosses the wire to the agent runtime.                                        |
| **Agent Runtime**  | The system that consumes OUI manifests, presents actions as tools to an LLM, and coordinates invocations. Examples: Closure Agent SDK, LangChain, custom orchestrators.                                            |
| **Transport**      | The communication layer between a surface and the agent runtime. OUI is transport-agnostic; bindings are defined for WebSocket, postMessage, and direct function call.                                             |
| **Activation**     | Conditions under which a surface is available. A surface that is not activated MUST NOT be presented to the agent as available.                                                                                    |
| **Protocol Event** | A typed message exchanged between surfaces and the agent runtime over the transport layer.                                                                                                                         |
| **Correlation ID** | A unique identifier (`requestId`) that links an action request to its corresponding result, enabling asynchronous request/response over any transport.                                                             |
| **Handler**        | The implementation function that executes when an action is invoked. Handlers are local to the surface and never cross the wire.                                                                                   |

---

## 3. Surface Object

A Surface is the top-level object in OUI. It represents a self-contained, controllable boundary within an application.

### 3.1 Schema

| Field          | Type               | Required | Description                                                                                                                                                                           |
| -------------- | ------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | `string`           | ✅       | Unique identifier for this surface. MUST be unique within the application scope. SHOULD use kebab-case (e.g., `document-editor`, `dataviz-wizard`).                                   |
| `name`         | `string`           | ✅       | Human-readable display name for the surface. Used in agent UIs and logs.                                                                                                              |
| `description`  | `string`           | ✅       | Natural-language description of what this surface does. This text is included in the agent's LLM context to inform tool selection. SHOULD be concise but descriptive (1–3 sentences). |
| `version`      | `string`           |          | Semantic version of this surface's contract (e.g., `1.0.0`). When present, agent runtimes MAY use this for compatibility checking.                                                    |
| `actions`      | `OUIAction[]`      | ✅       | Array of actions available on this surface. MUST contain at least one action.                                                                                                         |
| `observations` | `OUIObservation[]` |          | Array of observable state exposed by this surface. MAY be empty or omitted.                                                                                                           |
| `activation`   | `OUIActivation`    |          | Conditions under which this surface is active. If omitted, the surface is considered always active when registered.                                                                   |
| `metadata`     | `object`           |          | Arbitrary key-value pairs for implementation-specific extensions. Agent runtimes SHOULD pass metadata to the LLM context if it aids decision-making.                                  |

### 3.2 Identifier Requirements

Surface IDs:

- MUST match the pattern `^[a-z][a-z0-9-]*[a-z0-9]$` (lowercase letters, digits, hyphens; must start with a letter and end with a letter or digit)
- MUST be between 2 and 64 characters in length
- MUST be unique within a single application's registration scope

### 3.3 Description Best Practices

The `description` field is critical — it is the primary signal an LLM uses to decide whether to interact with a surface. Effective descriptions:

- State the surface's **purpose** (what it lets you do)
- Mention the **domain** (what kind of data/entities it works with)
- Are **concise** (avoid implementation details)

### 3.4 Example

```json
{
  "id": "document-editor",
  "name": "Document Editor",
  "description": "Rich text document editor. Supports creating, editing, formatting, and exporting documents.",
  "version": "1.2.0",
  "actions": [ ... ],
  "observations": [ ... ],
  "activation": {
    "routes": ["/documents/*"]
  },
  "metadata": {
    "maxDocumentSize": "10MB",
    "supportedFormats": ["markdown", "html", "pdf"]
  }
}
```

### 3.5 Lifecycle

A surface has the following lifecycle states:

```
[Defined] → [Registered] → [Active] → [Deregistered]
                              ↕
                          [Inactive]
```

- **Defined:** The surface is declared in code but not yet connected to a transport.
- **Registered:** The surface has been announced to the agent runtime via a `surface:register` event.
- **Active:** The surface's activation conditions are met; its actions are available for invocation.
- **Inactive:** The surface is registered but its activation conditions are not currently met. The agent runtime MUST NOT invoke actions on an inactive surface.
- **Deregistered:** The surface has been removed via a `surface:deregister` event. All references MUST be cleaned up.

---

## 4. Action Object

An Action represents a single operation an agent can perform on a surface. Each action is presented to the LLM as a callable tool.

### 4.1 Schema

| Field               | Type         | Required | Description                                                                                                                                                               |
| ------------------- | ------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | `string`     | ✅       | Unique action identifier within this surface. Becomes the tool name in the agent runtime. MUST use snake_case (e.g., `create_document`, `set_font_size`).                 |
| `description`       | `string`     | ✅       | Natural-language description of what this action does. Included in LLM context. SHOULD clearly state the effect and when to use it.                                       |
| `input`             | `JSONSchema` | ✅       | JSON Schema defining the action's input parameters. The agent runtime validates payloads against this schema before dispatching.                                          |
| `output`            | `JSONSchema` |          | JSON Schema defining the action's return value. When present, agent runtimes MAY validate results. If omitted, the result is still returned to the agent as untyped data. |
| `confirm`           | `boolean`    |          | Default: `false`. If `true`, the agent runtime MUST obtain user confirmation before executing this action. Use for destructive, irreversible, or high-impact operations.  |
| `async`             | `boolean`    |          | Default: `false`. If `true`, the action returns immediately with a tracking identifier. The actual result is delivered later via an `action:result` event.                |
| `usage`             | `string`     |          | Human-readable hint about when this action is appropriate. Supplements `description` with situational guidance (e.g., "Use after the user has selected a document").      |
| `preconditions`     | `string`     |          | Natural-language description of conditions that should be met before invocation. Expressed for the LLM's benefit, not as executable validation logic.                     |
| `estimatedDuration` | `string`     |          | Human-readable duration hint. One of: `"instant"`, `"< 1s"`, `"1-5s"`, `"5-30s"`, `"30-120s"`, `"> 2min"`, or a custom string. Helps agents manage user expectations.     |
| `tags`              | `string[]`   |          | Categorization tags (e.g., `["write", "destructive"]`, `["read-only"]`). Agent runtimes MAY use tags for filtering or policy enforcement.                                 |

### 4.2 Identifier Requirements

Action IDs:

- MUST match the pattern `^[a-z][a-z0-9_]*[a-z0-9]$` (lowercase letters, digits, underscores; must start with a letter and end with a letter or digit)
- MUST be between 2 and 64 characters in length
- MUST be unique within a single surface

### 4.3 Input Schema

The `input` field MUST be a valid JSON Schema object. The top-level schema SHOULD have `type: "object"` with a `properties` map. The `required` array specifies which properties are mandatory.

**Requirements:**

- Every property SHOULD include a `description` field to inform the LLM
- The schema MUST be self-contained (no external `$ref` references in manifest form)
- Default values SHOULD be specified where applicable

**Choices answered by name.** A choice is an `enum`, or a union of constants (`oneOf: [{ const, title }]`). An `enum` MAY carry `x-enum-titles`: the titles of its values, in its order, all of them or its first. An agent reads a choice by the titles a page shows and often answers with the title it read, or with a value in another case. Before an answer to a choice is refused, the agent runtime and the client SHOULD match it to an option: its value exactly; else, ignoring case and the spacing around and between words, an option's value; else an option's title. One option matched: the answer is that option's value. Several matched: the answer is refused, naming them, and never guessed.

**Example:**

```json
{
  "type": "object",
  "properties": {
    "title": {
      "type": "string",
      "description": "The document title",
      "minLength": 1,
      "maxLength": 255
    },
    "format": {
      "type": "string",
      "enum": ["markdown", "html", "plain"],
      "default": "markdown",
      "description": "The document format"
    },
    "tags": {
      "type": "array",
      "items": { "type": "string" },
      "description": "Optional categorization tags"
    }
  },
  "required": ["title"]
}
```

### 4.4 Output Schema

The `output` field, when present, defines the shape of the successful result's `data` payload. It follows the same JSON Schema rules as `input`.

If `output` is omitted, the action still returns a result — the `data` field is simply untyped from the spec's perspective.

### 4.5 Execution Semantics

#### 4.5.1 Synchronous Actions (`async: false` or omitted)

1. Agent runtime sends an `action:request` event with a unique `requestId`
2. Surface validates the input against the action's `input` schema
3. Surface executes the handler
4. Surface sends an `action:result` event with the same `requestId`
5. Agent runtime correlates the result and returns it to the LLM

The entire cycle MUST complete within the transport's configured timeout (see [Section 7.5](#75-timeouts)).

#### 4.5.2 Asynchronous Actions (`async: true`)

1. Agent runtime sends an `action:request` event with a unique `requestId`
2. Surface acknowledges receipt immediately with an `action:result` containing a tracking ID in `data`
3. When the operation completes, the surface sends a follow-up `action:result` with the same `requestId` and the final result

The initial acknowledgment MUST arrive within the transport timeout. The final result has no protocol-level timeout — the agent runtime tracks pending async operations independently.

#### 4.5.3 Confirmed Actions (`confirm: true`)

When an action has `confirm: true`:

1. Agent runtime receives the action invocation from the LLM
2. Agent runtime presents a confirmation prompt to the human user
3. If confirmed: proceeds with normal execution flow
4. If denied: returns a result with `success: false` and error code `ACTION_DENIED`

The confirmation UX is the agent runtime's responsibility. The surface is not involved in the confirmation flow.

### 4.6 Error Handling

When an action fails, the `action:result` MUST have `success: false` and include an `error` object:

```json
{
  "requestId": "req-abc123",
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Parameter 'title' must not be empty",
    "details": {
      "field": "title",
      "constraint": "minLength",
      "expected": 1,
      "actual": 0
    }
  },
  "timestamp": 1706000000000
}
```

#### Standard Error Codes

| Code                  | Description                                             |
| --------------------- | ------------------------------------------------------- |
| `ACTION_NOT_FOUND`    | The specified `actionId` does not exist on this surface |
| `VALIDATION_ERROR`    | Input parameters failed schema validation               |
| `PRECONDITION_FAILED` | Action preconditions are not met                        |
| `ACTION_DENIED`       | User denied confirmation for a `confirm: true` action   |
| `EXECUTION_ERROR`     | Handler threw an unhandled exception                    |
| `TIMEOUT`             | Action exceeded its execution timeout                   |
| `SURFACE_UNAVAILABLE` | The target surface is not currently active              |
| `INTERNAL_ERROR`      | An unexpected internal error occurred                   |

Implementations MAY define additional error codes. Custom codes SHOULD use a namespaced format (e.g., `app:quota_exceeded`).

### 4.7 Example

```json
{
  "id": "create_document",
  "description": "Create a new document in the workspace. Returns the document ID and URL.",
  "input": {
    "type": "object",
    "properties": {
      "title": {
        "type": "string",
        "description": "Document title",
        "minLength": 1
      },
      "template": {
        "type": "string",
        "enum": ["blank", "meeting-notes", "project-brief"],
        "default": "blank"
      }
    },
    "required": ["title"]
  },
  "output": {
    "type": "object",
    "properties": {
      "documentId": { "type": "string" },
      "url": { "type": "string", "format": "uri" },
      "createdAt": { "type": "string", "format": "date-time" }
    }
  },
  "confirm": false,
  "async": false,
  "usage": "Use when the user wants to create a new document. Prefer a descriptive title.",
  "estimatedDuration": "< 1s",
  "tags": ["write", "create"]
}
```

---

## 5. Observation Object

An Observation exposes a piece of application state to the agent runtime. Observations give agents situational awareness — they know what's on screen, what data is loaded, and what the current context is — without needing screenshots or DOM access.

### 5.1 Schema

| Field             | Type         | Required | Description                                                                                                                              |
| ----------------- | ------------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | `string`     | ✅       | Unique identifier within the surface. MUST use snake_case.                                                                               |
| `description`     | `string`     | ✅       | Natural-language description of what this observation represents. Included in LLM context.                                               |
| `schema`          | `JSONSchema` | ✅       | JSON Schema defining the shape of the observation's value.                                                                               |
| `updateFrequency` | `string`     |          | One of `"realtime"`, `"on-change"`, or `"polling"`. Defaults to `"on-change"`. Informs the agent runtime about expected update patterns. |

### 5.2 Identifier Requirements

Observation IDs follow the same rules as action IDs:

- MUST match `^[a-z][a-z0-9_]*[a-z0-9]$`
- MUST be between 2 and 64 characters
- MUST be unique within a single surface
- MUST NOT collide with action IDs on the same surface

### 5.3 Update Semantics

Observations are state snapshots pushed from the surface to the agent runtime.

#### 5.3.1 Update Frequencies

| Frequency   | Behavior                                                                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `realtime`  | Value is pushed on every frame/tick/render cycle. Use sparingly — appropriate for continuously changing values (cursor position, audio level). |
| `on-change` | Value is pushed whenever the underlying state changes. This is the default and RECOMMENDED mode for most observations.                         |
| `polling`   | The agent runtime must explicitly request the value. The surface does not push updates proactively.                                            |

#### 5.3.2 Push Model (Default)

For `realtime` and `on-change` observations:

1. When the surface is registered, it SHOULD emit an initial `observation:update` for each observation with the current value
2. When the underlying state changes, the surface emits an `observation:update` event
3. The agent runtime maintains the latest value for each observation
4. Values are included in the LLM's context on the next interaction

#### 5.3.3 Pull Model (`polling`)

For `polling` observations:

1. The agent runtime sends an `observation:request` event specifying the surface and observation IDs
2. The surface responds with an `observation:update` event containing the current value

Pull-mode observations are useful for expensive-to-compute state that shouldn't be pushed continuously.

### 5.4 Value Semantics

- Each `observation:update` carries the **complete** current value — not a delta or patch
- Implementations SHOULD deduplicate updates (don't push if the value hasn't changed)
- The value MUST conform to the observation's declared `schema`
- A value of `null` indicates the observation is currently unavailable (e.g., no document is open)

### 5.5 Example

```json
{
  "id": "document_state",
  "description": "Current state of the active document including title, word count, and selection",
  "schema": {
    "type": "object",
    "properties": {
      "documentId": { "type": "string" },
      "title": { "type": "string" },
      "wordCount": { "type": "integer" },
      "selectedText": {
        "type": "string",
        "description": "Currently selected text, empty if no selection"
      },
      "cursorPosition": {
        "type": "object",
        "properties": {
          "line": { "type": "integer" },
          "column": { "type": "integer" }
        }
      },
      "isDirty": {
        "type": "boolean",
        "description": "True if document has unsaved changes"
      }
    }
  },
  "updateFrequency": "on-change"
}
```

---

## 6. Activation Object

Activation defines the conditions under which a surface is available to the agent. Surfaces that fail their activation conditions MUST NOT be presented to the agent as available tools.

### 6.1 Schema

| Field         | Type                 | Required                 | Description                                                                                                                                                |
| ------------- | -------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `routes`      | `string \| string[]` |                          | URL path pattern(s) where this surface is active. Supports glob patterns (e.g., `/documents/*`, `/settings/**`).                                           |
| `entity`      | `object`             |                          | An entity that must be loaded/present for this surface to activate.                                                                                        |
| `entity.type` | `string`             | ✅ (if `entity` present) | The entity type (e.g., `"document"`, `"project"`, `"user-profile"`).                                                                                       |
| `entity.id`   | `string`             |                          | A specific entity ID. If omitted, any entity of the given type satisfies the condition.                                                                    |
| `condition`   | `string`             |                          | Free-form natural-language description of additional activation conditions. Not executable — serves as documentation for the agent runtime and developers. |

### 6.2 Evaluation Rules

- If `activation` is omitted entirely, the surface is **always active** when registered
- If multiple fields are present, **all conditions** must be met (logical AND)
- Route patterns are matched against the current application URL path
- Entity conditions are evaluated by the application and communicated via registration/deregistration events

### 6.3 Route Patterns

Route patterns follow simplified glob syntax:

| Pattern             | Matches                                                           |
| ------------------- | ----------------------------------------------------------------- |
| `/documents`        | Exactly `/documents`                                              |
| `/documents/*`      | `/documents/abc` but not `/documents/abc/edit`                    |
| `/documents/**`     | `/documents/abc`, `/documents/abc/edit`, `/documents/abc/edit/v2` |
| `/users/*/settings` | `/users/123/settings`                                             |

### 6.4 Dynamic Activation

Applications with complex activation logic SHOULD manage surface lifecycle explicitly:

- Register the surface (via `surface:register`) when conditions are met
- Deregister (via `surface:deregister`) when conditions are no longer met

The `activation` field in the manifest serves as **documentation** of when the surface is expected to be available. The actual lifecycle is managed by the application.

### 6.5 Example

```json
{
  "routes": ["/projects/*/dataviz", "/projects/*/charts"],
  "entity": {
    "type": "project"
  },
  "condition": "User must have edit permissions on the project"
}
```

---

## 7. Protocol

The OUI Protocol defines the message exchange between agent runtimes and surfaces. It is transport-agnostic — the same message types and semantics apply regardless of whether communication occurs over WebSocket, postMessage, or direct function calls.

### 7.1 Protocol Events

All communication consists of typed protocol events. Each event has a `type` string and a `payload` object.

| Event Type            | Direction         | Description                                                   |
| --------------------- | ----------------- | ------------------------------------------------------------- |
| `surface:register`    | Surface → Runtime | A surface is announcing itself as available                   |
| `surface:deregister`  | Surface → Runtime | A surface is announcing it is no longer available             |
| `action:request`      | Runtime → Surface | The agent is invoking an action                               |
| `action:result`       | Surface → Runtime | The surface is returning an action's result                   |
| `observation:update`  | Surface → Runtime | An observation value has changed                              |
| `observation:request` | Runtime → Surface | The agent is requesting a polling observation's current value |

### 7.2 Surface Registration and Deregistration

#### 7.2.1 Registration

When a surface becomes active, it MUST send a `surface:register` event:

```json
{
  "type": "surface:register",
  "payload": {
    "surface": {
      "id": "document-editor",
      "name": "Document Editor",
      "description": "Rich text editor for documents",
      "version": "1.2.0",
      "actions": [ ... ],
      "observations": [ ... ],
      "activation": { ... }
    },
    "timestamp": 1706000000000
  }
}
```

**Requirements:**

- The `surface` field contains the complete manifest (schema only, no handlers)
- The agent runtime MUST acknowledge registration by making the surface's actions available as tools
- If a surface with the same `id` is already registered, the new registration MUST replace the old one (hot-reload semantics)

#### 7.2.2 Deregistration

When a surface becomes inactive or is destroyed, it MUST send a `surface:deregister` event:

```json
{
  "type": "surface:deregister",
  "payload": {
    "surfaceId": "document-editor",
    "timestamp": 1706000000000
  }
}
```

**Requirements:**

- The agent runtime MUST remove the surface's actions from the available tool set
- Any pending action requests targeting this surface MUST be resolved with error code `SURFACE_UNAVAILABLE`
- Observation state for this surface MUST be discarded

### 7.3 Action Request and Result

#### 7.3.1 Action Request

When the agent invokes an action, the runtime sends an `action:request`:

```json
{
  "type": "action:request",
  "payload": {
    "requestId": "req-f47ac10b-58cc-4372-a567-0e02b2c3d479",
    "surfaceId": "document-editor",
    "actionId": "create_document",
    "params": {
      "title": "Q4 Planning",
      "template": "meeting-notes"
    },
    "timestamp": 1706000000000
  }
}
```

**Requirements:**

- `requestId` MUST be a globally unique string. UUID v4 is RECOMMENDED.
- `params` MUST conform to the action's declared `input` schema
- The agent runtime SHOULD validate `params` before sending; the surface MUST validate upon receipt
- `knownSurfaces` (OPTIONAL) is the `surfacesHash` of the client's surfaces that the agent runtime already holds, from the client's snapshot (§7.3.5) or an earlier result. A runtime that holds the client's surfaces SHOULD send it (§7.3.4).
- `approval` (OPTIONAL) is the person's approval the request runs on: `{ approvalId, argsHash }`. A client runs an action that needs approval only when it matches an unused, unexpired grant this client holds for exactly these params, and answers anything else `APPROVAL_REQUIRED`. A client that was never given that approval MUST refuse the request on its receipt (§7.3.7), and MUST NOT run or answer it: another client holds the grant, and its answer is the one that counts. A client MUST refuse a grant it already holds or has used.
- `turnId` (OPTIONAL) names the turn of the agent's work the request belongs to. An agent runtime whose work is divided into turns that a person can stop SHOULD send it. A client MAY refuse a request whose `turnId` is not its current turn; a refused request is not run, and its receipt (§7.3.7) says it was received and not accepted. A client MUST NOT refuse a request only because it carries no `turnId`.

#### 7.3.2 Action Result (Success)

```json
{
  "type": "action:result",
  "payload": {
    "requestId": "req-f47ac10b-58cc-4372-a567-0e02b2c3d479",
    "success": true,
    "data": {
      "documentId": "doc-789",
      "url": "/documents/doc-789",
      "createdAt": "2026-07-27T10:30:00Z"
    },
    "durationMs": 142,
    "timestamp": 1706000000142
  }
}
```

#### 7.3.3 Action Result (Failure)

```json
{
  "type": "action:result",
  "payload": {
    "requestId": "req-f47ac10b-58cc-4372-a567-0e02b2c3d479",
    "success": false,
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Parameter 'title' is required",
      "details": { "field": "title" }
    },
    "durationMs": 3,
    "timestamp": 1706000000003
  }
}
```

**Requirements:**

- The `requestId` in the result MUST exactly match the request's `requestId`
- Exactly one `action:result` MUST be sent for each `action:request` (for sync actions)
- For async actions: one immediate acknowledgment result, then one final result (both with the same `requestId`)
- If `success` is `false`, the `error` field MUST be present
- If `success` is `true`, the `error` field MUST NOT be present
- An async action's acknowledgment result MUST set `interim: true`; its final result MUST set `interim: false`
- An async action whose work failed MUST send its final result as a failure (`success: false`, with `error`); it MAY keep the work's own report in `data`
- A client runtime MAY tell the application when an async action's final result has been delivered and acknowledged (`OUISettledWork`; the reference runtime's `onSettled`), so the application can act on work that outlived the agent's turn: an agent client can start a turn in which the agent reports the outcome

#### 7.3.4 The Client's State After an Action

A result MAY carry the client's state once the action's effects settled:

| Field          | Type                                          | Description                                                                      |
| -------------- | --------------------------------------------- | -------------------------------------------------------------------------------- |
| `surfaces`     | `OUISurface[]`                                | Every surface active on the client after the action, when the runtime lacks them |
| `index`        | `OUISurfaceIndex[]`                           | The same in index form (§7.3.8), which a client sends in place of `surfaces`     |
| `fit`          | `OUIFit`                                      | What was shortened or left out so the result fits its byte budget (§7.3.9)       |
| `surfacesHash` | `string`                                      | The hash of those surfaces, always: `fnv1a64:` and 16 hex digits (see below)     |
| `observations` | `{ [surfaceId]: { [observationId]: value } }` | The latest observation values of those surfaces                                  |
| `settled`      | `boolean`                                     | `false` if the client's deadline passed before its UI settled                    |

A client's surfaces can weigh hundreds of kilobytes (every action's schema),
while what changed for one click is usually nothing. So the client sends
`surfaces` only when they differ from what the agent runtime holds:

- The client MUST send `surfacesHash`. It is `fnv1a64:` followed by the 64-bit
  FNV-1a hash, in 16 lowercase hex digits, of the surfaces' JSON with every
  object's keys sorted, taken over its UTF-16 code units.
- The client MUST include `surfaces` (or `index`, §7.3.8) when `surfacesHash`
  differs from the request's `knownSurfaces`, or the request carried none; it
  MAY leave them out otherwise. The hash is of whichever of the two it sends.
- For an async action's final result, the comparison is with the
  `surfacesHash` of its acknowledgment, which the runtime received first.
- A runtime that receives a result without `surfaces` MUST keep the surfaces it
  holds under that `surfacesHash`. If it holds none under that hash, it MUST
  treat the client's surfaces as unknown, and send no `knownSurfaces` until it
  has them again.

An action can change what the agent may do next: navigating unmounts one
page's surfaces and mounts another's. A client that reports `surfaces` lets
the agent act on the page the action led to, rather than on the capability set
it had before.

A client SHOULD wait until its UI settles before answering: no surface mounted
or unmounted and no observation changed for a quiet window, and no known work
(such as a route's code loading) still pending. It MUST answer by a deadline
regardless, with `settled: false`.

#### 7.3.5 Client Snapshot

A client MAY provide its surfaces and observations to the agent runtime as a
snapshot (`{ index, observations, surfacesHash }`, or `surfaces` in place of
`index`: §7.3.8), for example with each
request the user makes of the agent, instead of through registration events
(§7.2). Its `surfacesHash` is what the runtime then sends as `knownSurfaces`. A
runtime that works from snapshots needs no registry of its own, and cannot
hold a registration the client no longer has.

A client's snapshot is authoritative for that client. A runtime MUST NOT merge
snapshots from different clients of the same user into one capability set:
each client can act only on what it has mounted.

#### 7.3.6 A Refused Result

A relay between client and runtime can refuse a result: too large, invalid, or
over a rate limit. A result refused in silence leaves the runtime waiting out
its deadline and reporting an action that ran as one that did not answer. So:

- A receiver that refuses a result SHOULD acknowledge it as refused, with a
  reason (`{ "ok": false, "error": "<reason>" }` on a Socket.IO
  acknowledgment).
- A client whose result is refused MUST send it again, trimmed, with
  `delivery: { trimmed: true, reason, omitted }`. It leaves out a step at a
  time: first what the page offers (`index`, or `surfaces`), then also
  `observations`, then also `data`. What the page shows is given up after what
  it offers: an agent that can still see the page can carry on. The action's
  outcome (`success`, `error`) is never trimmed.
- A client SHOULD NOT need this: it fits what it sends to a byte budget first
  (§7.3.9).
- A runtime that receives a trimmed result MUST report the action's outcome as
  it happened, and SHOULD tell its agent what was left out, and why.

#### 7.3.7 Receipts and Repeated Requests

An agent runtime may send a request again when no answer has come, since a
client can join late. Each copy of a request MUST NOT produce another copy of
its answer while the first is on its way. Copies of a large answer queue on one
connection, ahead of the next request's answer, and turn a slow answer into
missed ones. So:

- The client MAY acknowledge receipt of a request when the sender asks for an
  acknowledgment. It acknowledges with `{ "ok": true }`, or with
  `{ "ok": false, "reason" }` for a request it does not accept. A sender that
  holds a receipt SHOULD wait for the answer rather than send the request
  again, and SHOULD back off between sends while it holds none.
- The client MUST run a request id once. It MUST NOT answer a repeat while the
  first answer is being worked out, or once the receiver acknowledged it.
- The client MUST NOT answer a repeat while the first answer is unacknowledged
  and was sent less than a re-answer interval ago (default 8 s). After that
  interval the answer may have been lost, and the client answers the repeat
  with the same result.

#### 7.3.8 The Index Form

A page's action definitions weigh what its whole catalogue weighs: on a studio
page, several hundred kilobytes, most of it the input schemas of a few actions.
That is more than a frame may carry, and more than an agent's model can be
given on every call. So a client sends its surfaces in **index form** unless it
was made to send definitions:

```ts
interface OUISurfaceIndex {
  id: string;
  name: string;
  description: string;
  observations?: OUIObservationIndexEntry[];
  index: OUIActionIndexEntry[];
  idPrefix?: string; // the start the whole catalog's action ids share, declared by the client
}

interface OUIObservationIndexEntry {
  id: string;
  schema?: JSONSchema; // only what leads to an `x-rows` declaration, when there is one
}

interface OUIActionIndexEntry {
  id: string;
  title?: string;
  description: string; // the first sentence, at most 160 characters, without an opening that only repeats the title (`Title: …`, `Press "Title": …`)
  effect?: OUIEffectKind;
  confirm?: boolean;
  async?: boolean;
  estimatedDuration?: string;
  maxDurationMs?: number; // an async action's polling limit
  input: string; // what it takes, in one line, at most 120 characters
  inputWhole?: string; // what it takes said whole, where `input` leaves some of it out, at most 400 characters
  choices?: Record<string, string>; // each choice it takes whose options have titles, by property: its options in one line
  definitionHash: string; // the first 32 bits of the 64-bit FNV-1a of the definition's sorted-key JSON, 8 hex digits
}
```

- An entry is derived from the action's definition by rule, so the same
  definition gives the same entry everywhere.
- An observation is carried by its id, with `schema` reduced to `x-rows`, `items`
  and `properties` where they lead to an `x-rows` declaration. An agent runtime
  needs those to shorten a list of rows by rule (§7.3.9). A definition in full
  form (`surfaces`) keeps the whole declaration.
- `input` names the input's properties with their types, required ones first,
  optional ones marked `?`, the first six, as many whole ones as fit in 120
  characters, then `+N more`. An action that takes
  nothing has `none`. A union has `one of N shapes`, and `by <property>` when
  one property tells its members apart. A property that names a row says which
  list: `row of <list>` (`rows of <list>` for several), from its `x-row-of` (a
  list of a control's rows, `state/lists/<control id>`) or its `x-ref` (an
  `x-rows` list; several joined with `|`), before an enum of the rows' keys it
  may also have. An agent runtime MAY say the start the lists of a surface's
  lines share once, as it may an id start, and give each line the rest.
  A union of constants (`oneOf` of `const`s) is said by its values, as an
  `enum` is.
- `inputWhole` says what the action takes whole where `input` leaves some
  of it out (`+N more`) or says it in outline (`list`, `object`, a cut line),
  as tersely as `input`: every property, required ones first, a text by its
  name alone; a list as its item in brackets and how many (`[px]×2`,
  `[{from; role?}]×≤10`); an object by its fields, `{<field>; <field>?:
<type>}`, its first eight, one level deep (an object inside one is
  `object(N)`; a list's items are at its own level); a number with a range or
  a unit by them alone (`0–1 fraction`); a choice by its first values as
  `input` says them; a file by its first four media types. It is at most 400
  characters: a property too long to say whole is said as `input` says it,
  longest first, and what still does not fit is counted. It is carried only
  where it then says everything but a long choice's other values: never with
  `+N more`, `object(N)`, `one of N`, a bare `list` or `object`, or cut short.
  An agent runtime SHOULD give a line `inputWhole` in place of `input`. To fit
  its index it SHOULD give `input` instead first of all, the lines that save
  most first, before it leaves out anything else a line says.
- `choices` says, for each input property that is a choice whose options have
  titles that say more than their values, those options in one line: each as
  `<value> = <title>`, or the value alone where its title says nothing more
  (equal to it once case, punctuation, spacing and a final plural `s` are set
  aside: `midi = MIDI` is `midi`, `8 = 8ths` stays), the first eight,
  each title at most 32 characters (a longer one ends in `…`), parted by `|`,
  then `+N more`, with `null | ` first when the choice may be left empty. A
  choice of more than four options none of whose titles says more is said by
  its first eight values, as an enum is (`a|b|…|h|…(N)`). The
  titles come from a union of titled constants (`oneOf: [{ const, title }]`) or
  from an `enum`'s `x-enum-titles` (the titles of its values, in order);
  a list of choices gives its items'. A choice whose options a page gives at
  run time (a song's sections, a document's clips) has values that name nothing
  a person says, so without its titles an agent asks for the definition before
  choosing. An agent runtime SHOULD say a choice by its `choices` line in place
  of its values, and MAY say it by its values alone to fit its index.
- `idPrefix` is the start every action id of the surface's whole catalog
  shares, in whole `_`-separated words, with each id keeping at least one word
  of its own (`sharedIdPrefix`; at least three ids). A client that knows its
  whole catalog, not only the actions shown now, declares it (on the surface,
  `OUISurface.idPrefix`, and so on its index); an empty string declares there
  is none, and a runtime then folds nothing for the surface. An agent runtime MAY then name
  the surface's actions to its model by the rest of each id, and MUST resolve
  such a name to the one action it means, accept the full id exactly as before,
  and refuse a name that more than one surface's actions end in. Declared from
  the whole catalog, the names stay the same while controls show and hide.
- A snapshot and a result carry `index` in place of `surfaces`. Exactly one of
  the two is present, and `surfacesHash` is the hash of the one that is.
- An agent runtime MUST accept both forms. From full surfaces it can derive the
  same index.
- An agent runtime fetches an action's definition when it needs it (§7.3.10),
  and MAY keep it until the entry's `definitionHash` changes.
- `definitionHash` is opaque to an agent runtime: it compares an action's hash
  only with that action's earlier one, as strings, and MUST accept a hash of any
  length (an entry made before 0.8 carries 16 hex digits and a `definitionBytes`
  field, which a runtime ignores). `surfacesHash` stays 64 bits: it is compared
  across the whole page.

#### 7.3.9 Fitting a Frame

A frame larger than its receiver accepts is refused whole, and the agent then
knows nothing of the page. So a client fits what it sends to a byte budget
before it sends it (by default 480 KB for a result and 256 KB for a snapshot):

1. What the page offers (`index`) goes whole.
2. The action's `data` goes whole, unless it alone leaves no room for the
   page's observations. Then it is left out, and `fit.data` gives its size and
   the most a frame could carry: `{ bytes, limit }`. The action's outcome stands.
3. The observations take what is left. When they exceed it, the client shortens
   them by rule, stopping as soon as they fit:
   - every list longer than 200 rows is cut to 200, then to 50, 20, 5 and 0;
   - then every text longer than 2,000 characters is cut to that;
   - then whole observation values are left out (`null`), the largest first.

Each cut is reported in `fit.observations`:

```ts
interface OUIFitCut {
  surface: string;
  observation: string;
  path: string; // JSON Pointer (RFC 6901) into the observation's value; "" is the value
  kind: "list" | "text" | "value";
  total: number; // rows, characters, or bytes
  kept: number;
}
```

An agent runtime SHOULD tell its agent what was cut, and how to read the rest
(§7.3.10).

#### 7.3.10 The Runtime's Own Actions

The surface id `oui` belongs to the client's surface runtime. No surface may be
defined with it. The runtime answers its actions itself, at once: they read
what the client holds and change nothing, so there is nothing to settle, and
their result carries `data` and `surfacesHash` only.

**`oui.describe`** returns the definitions of mounted actions, as the page has
them now (including what it narrowed at run time):

- Params: `{ actions: [{ surface, action }, …] }`, at least one.
- Data: `{ definitions: [{ surface, action: OUIAction }], missing?, deferred? }`.
  `missing` names what is not on screen. `deferred` names what did not fit this
  frame and is asked for again; the first definition found always goes.

**`oui.read`** returns part of an observation's current value:

- Params: `{ surface, observation, path?, offset?, limit? }`. `path` is a JSON
  Pointer into the value.
- For a list, data is `{ rows, total, offset, more?, next? }`: `limit` rows from
  `offset` (50 by default), fewer when they would not fit the frame, and where
  the next page begins.
- For any other value, data is `{ value, fit? }`, fitted as in §7.3.9.
- An unknown surface, observation or path is `NOT_FOUND`.

**`oui.find`** and **`oui.guide`** read what the app knows of itself: its whole
build, not only what is on screen. A runtime answers them only when its host
gives it a lookup (`lookup` at creation, or `setLookup` later), and its
snapshot then names what the lookup answers: `lookup: ["find", "guide"]`, or
only one of them. A snapshot without `lookup` answers neither, and an agent
runtime offers the tools that use them only to a client whose snapshot names
them.

- **`oui.find`** searches every action of the build by words. Params:
  `{ query, limit? }`. Data is the host's: each match with its page, the way to
  it from the page the person is on, and what it needs first.
- **`oui.guide`** returns one page's knowledge without going there. Params:
  `{ page, from? }`, the page named by its route, an address on it, or its
  title. Data is the host's.
- Both change nothing in the page. The host's lookup answers with
  `{ success, data }` or `{ success: false, error }`; a lookup that throws is
  `LOOKUP_FAILED` with its message, and an answer larger than a frame carries is
  `TOO_LARGE`. A runtime without a lookup answers either with
  `ACTION_NOT_FOUND`.

#### 7.3.11 Inputs That Take an Attached File

An action input MAY take a file the user attached to their conversation with the agent. It is a string schema with the format `oui-attachment` and a declaration of what the action takes:

```json
{
  "type": "string",
  "format": "oui-attachment",
  "x-oui-attachment": {
    "as": "file",
    "mediaTypes": ["image/png", "image/jpeg"]
  }
}
```

- `as` is `file` (the action receives a `File`, as the user's own file choice produces) or `text` (the action receives the file's text, for an input that takes markup or JSON).
- `mediaTypes` lists the types the input accepts; a type ending in `/*` accepts the family. Without it, any file is accepted.
- Such an input is a property of the action's input, or the items of a list property. It is nowhere else: not inside an object property, a list of lists, or an `anyOf`, `oneOf` or `allOf` alternative.

**Requirements:**

- The agent runtime MUST send the attachment's id, never the file's content. An id is 8 to 64 characters of `A–Z`, `a–z`, `0–9`, `_` and `-`.
- The agent runtime MUST check, before it sends the request, that each file is one of the conversation's and of a type the input accepts.
- The client MUST resolve each id through its host before the handler runs. The host MUST check that the file is the user's.
- The client MUST check the file's type against `mediaTypes` for `text` inputs as well as `file` inputs. A host resolving a `text` input gives the file, or its text with its name and type; text whose type is unknown is taken only by an input that accepts any type.
- The client MUST refuse the request without running the handler when an id cannot be resolved or names a file of a type the input does not accept (`ATTACHMENT_UNAVAILABLE`), when a list input names more than 20 files (`ATTACHMENT_UNAVAILABLE`), when it has no way to resolve files (`ATTACHMENTS_UNSUPPORTED`), and when the action declares an attachment input anywhere other than where it may be (`ATTACHMENT_INPUT_UNSUPPORTED`).
- A file named more than once in one request SHOULD be resolved once, and a list's files a few at a time.
- An approval (§7.3.6) is of the request as sent: it binds the file by its id.
- The action's index entry (§7.3.8) MUST describe the input as a file, not as a string.

### 7.4 Observation Updates

#### 7.4.1 Push Update

```json
{
  "type": "observation:update",
  "payload": {
    "surfaceId": "document-editor",
    "observationId": "document_state",
    "value": {
      "documentId": "doc-789",
      "title": "Q4 Planning",
      "wordCount": 1247,
      "selectedText": "",
      "cursorPosition": { "line": 42, "column": 8 },
      "isDirty": true
    },
    "timestamp": 1706000001000
  }
}
```

#### 7.4.2 Pull Request

```json
{
  "type": "observation:request",
  "payload": {
    "surfaceId": "document-editor",
    "observationId": "document_state",
    "requestId": "obs-req-001",
    "timestamp": 1706000002000
  }
}
```

The surface responds with a standard `observation:update` event.

**Requirements:**

- The `value` MUST conform to the observation's declared `schema`
- Surfaces SHOULD batch rapid observation updates (e.g., debounce to max 10 updates/second for `on-change` observations)
- The agent runtime MUST handle out-of-order updates gracefully — always use the latest `timestamp`

### 7.5 Timeouts

Timeouts prevent resource leaks and provide predictable failure modes.

| Scenario                      | Default Timeout | Configurable |
| ----------------------------- | --------------- | ------------ |
| Synchronous action execution  | 30,000 ms       | Yes          |
| Action acknowledgment (async) | 5,000 ms        | Yes          |
| Surface registration response | 10,000 ms       | Yes          |
| Observation pull request      | 5,000 ms        | Yes          |

When a timeout expires:

- The agent runtime MUST generate a synthetic `action:result` with `success: false` and error code `TIMEOUT`
- The agent runtime MUST NOT retry automatically (retry policy is the agent's decision)
- The surface MAY still complete the operation; late results SHOULD be silently discarded by the runtime

### 7.6 Error Handling

#### 7.6.1 Transport-Level Errors

If the transport connection is lost:

- All registered surfaces MUST be considered deregistered
- All pending action requests MUST be resolved with error code `SURFACE_UNAVAILABLE`
- On reconnection, surfaces MUST re-register

#### 7.6.2 Protocol-Level Errors

If a protocol event is malformed:

- The receiving party MUST ignore the event
- The receiving party SHOULD log a warning
- The receiving party MUST NOT crash or close the connection

#### 7.6.3 Application-Level Errors

Errors within action handlers are captured and returned as `action:result` with `success: false`. Unhandled exceptions MUST be caught by the surface runtime and returned with error code `EXECUTION_ERROR`.

### 7.7 Ordering Guarantees

- Events from a single surface MUST be delivered in order
- Events from different surfaces have no ordering guarantee relative to each other
- The agent runtime MUST process `action:result` events before dispatching subsequent `action:request` events for the same surface (no concurrent actions on a single surface unless explicitly supported)

---

## 8. Transport Layer

OUI is transport-agnostic. This section defines normative bindings for three transports. Implementations MAY support additional transports provided they satisfy the protocol semantics defined in [Section 7](#7-protocol).

### 8.1 Transport Interface

All transports MUST implement the following abstract interface:

```typescript
interface OUITransport {
  /** Send a protocol event to the remote side */
  send(event: OUIProtocolEvent): void;

  /** Register a handler for incoming protocol events */
  onEvent(handler: (event: OUIProtocolEvent) => void): void;

  /** Establish the transport connection */
  connect(): Promise<void>;

  /** Tear down the transport connection */
  disconnect(): void;

  /** Current connection state */
  readonly state: "disconnected" | "connecting" | "connected";
}
```

### 8.2 WebSocket Binding

**Use case:** Browser application communicating with a server-side agent runtime, or any networked scenario.

#### 8.2.1 Connection

- The surface connects to the agent runtime's WebSocket endpoint
- URL format: `ws[s]://{host}:{port}/oui/v1`
- The connection MUST use TLS (`wss://`) in production environments

#### 8.2.2 Message Format

Each WebSocket message is a UTF-8 encoded JSON string representing a single `OUIProtocolEvent`:

```json
{
  "type": "action:request",
  "payload": { ... }
}
```

- Messages MUST be valid JSON
- Binary messages MUST NOT be used for protocol events
- Maximum message size: 1 MB (configurable)

#### 8.2.3 Connection Lifecycle

```
Client (Surface)                    Server (Agent Runtime)
     |                                      |
     |--- WebSocket Connect --------------->|
     |<-- 101 Switching Protocols ----------|
     |                                      |
     |--- surface:register ---------------->|
     |                                      |
     |<-- action:request -------------------|
     |--- action:result ------------------->|
     |                                      |
     |--- observation:update -------------->|
     |                                      |
     |--- surface:deregister -------------->|
     |--- Close Connection ---------------->|
```

#### 8.2.4 Reconnection

- On unexpected disconnection, the surface SHOULD attempt reconnection with exponential backoff
- Initial retry delay: 1 second
- Maximum retry delay: 30 seconds
- Backoff multiplier: 2x
- On successful reconnection, the surface MUST re-register all active surfaces

#### 8.2.5 Heartbeat

- The transport SHOULD implement WebSocket ping/pong frames
- Ping interval: 30 seconds
- If no pong is received within 10 seconds, the connection SHOULD be considered dead

### 8.3 postMessage Binding

**Use case:** Surface running in an iframe or web worker communicating with a parent/host page agent runtime.

#### 8.3.1 Message Format

```javascript
window.parent.postMessage({
  __oui__: true,
  event: {
    type: "surface:register",
    payload: { ... }
  }
}, targetOrigin);
```

- All OUI messages MUST include the `__oui__: true` discriminator field
- The `targetOrigin` MUST be set to the specific expected origin (never `"*"` in production)
- Receivers MUST verify `event.origin` matches the expected source

#### 8.3.2 Channel Establishment

1. The host page creates an iframe or web worker
2. The embedded surface sends a handshake message: `{ __oui__: true, handshake: "oui-v1" }`
3. The host acknowledges: `{ __oui__: true, handshake: "oui-v1-ack" }`
4. The surface proceeds with `surface:register`

#### 8.3.3 Security

- Messages from unexpected origins MUST be silently ignored
- The host SHOULD validate that the iframe's `src` matches a trusted allowlist before accepting registration
- Structured clone serialization ensures no prototype pollution

### 8.4 Direct Function Call Binding

**Use case:** Surface and agent runtime in the same JavaScript process (e.g., API surfaces, server-side rendering, testing).

#### 8.4.1 Interface

When both sides are in the same process, the transport reduces to direct function invocation:

```typescript
interface DirectTransport {
  /** Surface calls this to emit events to the runtime */
  emitToRuntime(event: OUIProtocolEvent): void;

  /** Runtime calls this to emit events to the surface */
  emitToSurface(event: OUIProtocolEvent): void;
}
```

#### 8.4.2 Synchronous vs. Asynchronous

Even in direct-call mode:

- Action handlers MUST be invoked asynchronously (via `await` or microtask)
- The protocol's event-based semantics are preserved — the runtime still receives `action:result` events
- This ensures behavioral consistency regardless of transport

#### 8.4.3 Testing

Direct function call transport is the RECOMMENDED approach for unit and integration testing of surfaces. It allows tests to:

- Register a surface
- Send action requests
- Assert on action results
- Verify observation updates

All without network overhead or browser infrastructure.

### 8.5 Transport Selection

| Scenario                      | Recommended Transport    |
| ----------------------------- | ------------------------ |
| Web app ↔ remote agent server | WebSocket                |
| Iframe plugin ↔ host app      | postMessage              |
| Web worker ↔ main thread      | postMessage              |
| Same-process SDK integration  | Direct function call     |
| Server-side rendering         | Direct function call     |
| Automated testing             | Direct function call     |
| Electron main ↔ renderer      | postMessage or WebSocket |
| React Native                  | WebSocket                |

---

## 9. Security Considerations

OUI surfaces expose application capabilities to external agent runtimes. Security is a first-class concern.

### 9.1 Consent Model

#### 9.1.1 Developer Consent

- Only capabilities that are **explicitly declared** in a surface are exposed. OUI never infers or auto-discovers capabilities.
- Developers choose what to expose. If an action is not in the manifest, it does not exist to the agent.
- The `metadata` field MUST NOT be used to expose sensitive information (API keys, internal IDs not meant for agents).

#### 9.1.2 User Consent

- Agent runtimes SHOULD inform users which surfaces are active and what actions are available
- Agent runtimes MUST honor the `confirm` flag on actions
- Users SHOULD be able to disable specific surfaces or actions at runtime
- Agent runtimes SHOULD log all action invocations for user auditability

### 9.2 Action Confirmation

The `confirm: true` flag is the primary mechanism for protecting high-impact operations:

| Operation Type                              | Confirm Recommended |
| ------------------------------------------- | ------------------- |
| Read-only / query                           | No                  |
| Create / add                                | Situational         |
| Update / modify                             | Situational         |
| Delete / destroy                            | Yes                 |
| External side effects (send email, publish) | Yes                 |
| Financial transactions                      | Yes                 |
| Permission changes                          | Yes                 |

Agent runtimes MUST NOT bypass confirmation. The confirmation prompt MUST clearly describe:

- Which action is being invoked
- What parameters are being passed
- The expected effect (from the action's `description`)

### 9.3 Scope Limiting

#### 9.3.1 Surface Scoping

Applications SHOULD scope surfaces narrowly:

- One surface per feature or page (not one monolithic surface for the entire app)
- Only expose actions relevant to the surface's domain
- Prefer many small surfaces over few large ones

#### 9.3.2 Input Validation

- Surfaces MUST validate all input parameters against the declared `input` schema before execution
- Surfaces MUST NOT trust input from the agent runtime without validation
- String inputs SHOULD be bounded (`maxLength`) to prevent injection attacks
- Array inputs SHOULD be bounded (`maxItems`) to prevent resource exhaustion

#### 9.3.3 Output Sanitization

- Action results MUST NOT include sensitive data not intended for the agent (e.g., internal tokens, other users' PII)
- Observation values MUST NOT expose data beyond what the current user is authorized to see

### 9.4 Transport Security

| Transport   | Security Requirement                                                                                              |
| ----------- | ----------------------------------------------------------------------------------------------------------------- |
| WebSocket   | MUST use TLS (`wss://`) in production. SHOULD authenticate the connection (e.g., via token in initial handshake). |
| postMessage | MUST validate `origin`. MUST NOT use `targetOrigin: "*"` in production.                                           |
| Direct call | Inherits the process's security context. No additional requirements.                                              |

### 9.5 Rate Limiting

- Surfaces SHOULD implement rate limiting on action execution to prevent abuse
- Agent runtimes SHOULD implement rate limiting on action requests to prevent runaway loops
- Observation updates SHOULD be throttled to prevent flooding (RECOMMENDED: max 10 updates/second per observation)

### 9.6 Capability Enumeration

The manifest is readable by the agent runtime. This means:

- Do not include security-sensitive information in action descriptions
- Do not expose admin-only actions to non-admin agent sessions
- Consider per-role surface variants if different users have different capabilities

---

## 10. Conformance

### 10.1 Conformance Levels

This specification defines two conformance targets:

#### 10.1.1 OUI-Compliant Surface

An application surface is **OUI-compliant** if it:

1. **Declares a valid manifest.** The surface's manifest conforms to the schemas defined in Sections 3–6. All REQUIRED fields are present. All field values conform to their specified types and constraints.

2. **Implements the protocol.** The surface correctly sends and receives protocol events as defined in Section 7. Specifically:
   - Sends `surface:register` on activation with a complete manifest
   - Sends `surface:deregister` on deactivation
   - Receives `action:request` events and returns `action:result` events with correct `requestId` correlation
   - Emits `observation:update` events according to declared `updateFrequency`

3. **Validates inputs.** The surface validates `action:request` parameters against the declared `input` schema before executing the handler.

4. **Handles errors gracefully.** Action handlers never throw unhandled exceptions that crash the surface. All failures are reported as `action:result` with `success: false`.

5. **Respects timeouts.** Synchronous actions complete within 30 seconds (or the configured timeout). Async actions acknowledge within 5 seconds.

6. **Implements at least one transport.** The surface is reachable via at least one of the defined transport bindings (WebSocket, postMessage, or direct call).

#### 10.1.2 OUI-Compliant Agent Runtime

An agent runtime is **OUI-compliant** if it:

1. **Consumes manifests correctly.** Parses surface manifests and presents actions as tools to the LLM with correct descriptions and input schemas.

2. **Implements the protocol.** Correctly sends and receives all protocol events:
   - Processes `surface:register` and `surface:deregister` events
   - Sends well-formed `action:request` events with unique `requestId` values
   - Correlates `action:result` events by `requestId`
   - Processes `observation:update` events and makes values available to the LLM

3. **Validates before dispatch.** Validates action parameters against the declared `input` schema before sending `action:request`.

4. **Honors confirmation.** Presents confirmation prompts for `confirm: true` actions. Never bypasses.

5. **Implements timeouts.** Enforces timeout limits and generates synthetic timeout results when exceeded.

6. **Cleans up on disconnect.** Removes surfaces and resolves pending requests on transport disconnection.

### 10.2 Versioning

This specification is versioned using [Semantic Versioning](https://semver.org/):

- **MAJOR** version: incompatible protocol changes
- **MINOR** version: backwards-compatible additions (new optional fields, new event types)
- **PATCH** version: clarifications and editorial fixes

Surfaces and runtimes SHOULD declare which spec version they implement. Compatibility negotiation is out of scope for v0.1 but is expected in a future version.

### 10.3 Extension Points

The specification provides explicit extension mechanisms:

| Extension Point        | Mechanism                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------ |
| Surface metadata       | The `metadata` field on `OUISurface` accepts arbitrary key-value pairs                           |
| Custom error codes     | Namespaced codes (e.g., `app:custom_error`) alongside standard codes                             |
| Custom protocol events | Implementations MAY define additional event types prefixed with `x-` (e.g., `x-analytics:track`) |
| Transport extensions   | Custom transports that implement the `OUITransport` interface                                    |

Extensions MUST NOT conflict with the standard protocol. Receivers that encounter unknown event types MUST silently ignore them.

### 10.4 Compliance Testing

A reference test suite will be provided in the `@oui/compliance` package (planned). It will verify:

- Manifest schema validity
- Protocol event correctness (registration, action round-trip, observation delivery)
- Timeout behavior
- Error handling
- Transport binding correctness

Until the compliance suite is available, implementations SHOULD self-verify against the requirements in Sections 10.1.1 and 10.1.2.

---

## Appendix A: Full Protocol Event Schema

```typescript
type OUIProtocolEvent =
  | { type: "surface:register"; payload: OUISurfaceRegistration }
  | { type: "surface:deregister"; payload: OUISurfaceDeregistration }
  | { type: "action:request"; payload: OUIActionRequest }
  | { type: "action:result"; payload: OUIActionResult }
  | { type: "observation:update"; payload: OUIObservationUpdate }
  | { type: "observation:request"; payload: OUIObservationRequest };
```

### OUISurfaceRegistration

```typescript
{
  surface: OUISurface; // Complete manifest
  timestamp: number; // Unix epoch milliseconds
}
```

### OUISurfaceDeregistration

```typescript
{
  surfaceId: string; // ID of surface being removed
  timestamp: number;
}
```

### OUIActionRequest

```typescript
{
  requestId: string; // UUID v4 recommended
  surfaceId: string; // Target surface
  actionId: string; // Target action
  params: object; // Input conforming to action's input schema
  timestamp: number;
}
```

### OUIActionResult

```typescript
{
  requestId: string;     // Correlates to request
  success: boolean;
  data?: unknown;        // Present when success = true
  error?: {              // Present when success = false
    code: string;
    message: string;
    details?: unknown;
  };
  durationMs?: number;   // Execution time
  timestamp: number;
}
```

### OUIObservationUpdate

```typescript
{
  surfaceId: string;
  observationId: string;
  value: unknown; // Conforms to observation's schema
  timestamp: number;
}
```

### OUIObservationRequest

```typescript
{
  surfaceId: string;
  observationId: string;
  requestId: string;
  timestamp: number;
}
```

---

## Appendix B: Complete Example — Todo Application

This appendix shows a full OUI manifest for a todo application, demonstrating all object types.

```json
{
  "id": "todo-app",
  "name": "Todo Application",
  "description": "A task management application. Supports creating, completing, prioritizing, and filtering todo items.",
  "version": "1.0.0",
  "actions": [
    {
      "id": "add_todo",
      "description": "Add a new todo item to the list",
      "input": {
        "type": "object",
        "properties": {
          "title": {
            "type": "string",
            "description": "The todo text",
            "minLength": 1,
            "maxLength": 500
          },
          "priority": {
            "type": "string",
            "enum": ["low", "medium", "high"],
            "default": "medium",
            "description": "Priority level"
          },
          "dueDate": {
            "type": "string",
            "format": "date",
            "description": "Optional due date (ISO 8601 date)"
          }
        },
        "required": ["title"]
      },
      "output": {
        "type": "object",
        "properties": {
          "id": { "type": "string" },
          "created": { "type": "boolean" }
        }
      },
      "estimatedDuration": "instant",
      "tags": ["write", "create"]
    },
    {
      "id": "complete_todo",
      "description": "Mark a todo item as completed",
      "input": {
        "type": "object",
        "properties": {
          "todoId": {
            "type": "string",
            "description": "The ID of the todo to complete"
          }
        },
        "required": ["todoId"]
      },
      "output": {
        "type": "object",
        "properties": {
          "success": { "type": "boolean" },
          "completedAt": { "type": "string", "format": "date-time" }
        }
      },
      "estimatedDuration": "instant",
      "tags": ["write", "update"]
    },
    {
      "id": "delete_todo",
      "description": "Permanently delete a todo item",
      "input": {
        "type": "object",
        "properties": {
          "todoId": {
            "type": "string",
            "description": "The ID of the todo to delete"
          }
        },
        "required": ["todoId"]
      },
      "confirm": true,
      "estimatedDuration": "instant",
      "tags": ["write", "destructive"]
    },
    {
      "id": "bulk_complete",
      "description": "Mark multiple todo items as completed at once",
      "input": {
        "type": "object",
        "properties": {
          "todoIds": {
            "type": "array",
            "items": { "type": "string" },
            "minItems": 1,
            "maxItems": 100,
            "description": "Array of todo IDs to complete"
          }
        },
        "required": ["todoIds"]
      },
      "output": {
        "type": "object",
        "properties": {
          "completed": { "type": "integer" },
          "failed": { "type": "integer" }
        }
      },
      "async": true,
      "estimatedDuration": "1-5s",
      "tags": ["write", "bulk"]
    }
  ],
  "observations": [
    {
      "id": "todo_list",
      "description": "Current state of all visible todo items, reflecting active filters",
      "schema": {
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "id": { "type": "string" },
            "title": { "type": "string" },
            "completed": { "type": "boolean" },
            "priority": { "type": "string", "enum": ["low", "medium", "high"] },
            "dueDate": { "type": "string", "format": "date" },
            "createdAt": { "type": "string", "format": "date-time" }
          }
        }
      },
      "updateFrequency": "on-change"
    },
    {
      "id": "active_filter",
      "description": "Currently active filter applied to the todo list",
      "schema": {
        "type": "object",
        "properties": {
          "status": {
            "type": "string",
            "enum": ["all", "active", "completed"]
          },
          "priority": {
            "type": "string",
            "enum": ["all", "low", "medium", "high"]
          }
        }
      },
      "updateFrequency": "on-change"
    },
    {
      "id": "stats",
      "description": "Summary statistics for the todo list",
      "schema": {
        "type": "object",
        "properties": {
          "total": { "type": "integer" },
          "active": { "type": "integer" },
          "completed": { "type": "integer" },
          "overdue": { "type": "integer" }
        }
      },
      "updateFrequency": "on-change"
    }
  ],
  "activation": {
    "routes": ["/todos", "/todos/**"]
  },
  "metadata": {
    "maxTodos": 1000,
    "supportedPriorities": ["low", "medium", "high"]
  }
}
```

---

## Appendix C: Relationship to Existing Standards

| Standard                                                                          | Relationship to OUI                                                                                                                                                     |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [OpenAPI](https://spec.openapis.org/oas/latest.html)                              | Complementary. OpenAPI describes HTTP APIs; OUI describes UI capabilities. An app may expose both.                                                                      |
| [JSON Schema](https://json-schema.org/)                                           | Foundation. OUI uses JSON Schema for all input/output/observation type definitions.                                                                                     |
| [JSON-RPC](https://www.jsonrpc.org/specification)                                 | Inspiration. OUI's request/result correlation is similar to JSON-RPC's `id` field, but OUI adds lifecycle (registration, observations).                                 |
| [Language Server Protocol](https://microsoft.github.io/language-server-protocol/) | Inspiration. LSP's capability negotiation and typed messages influenced OUI's protocol design.                                                                          |
| [Web Components](https://developer.mozilla.org/en-US/docs/Web/API/Web_components) | Orthogonal. Web Components define UI encapsulation at the DOM level; OUI defines semantic capability exposure at the agent level.                                       |
| [MCP (Model Context Protocol)](https://modelcontextprotocol.io/)                  | Related. MCP defines tools/resources for LLMs in a server context. OUI is specifically designed for UI surfaces with lifecycle, activation, and real-time observations. |
| [WAI-ARIA](https://www.w3.org/WAI/ARIA/apg/)                                      | Complementary. ARIA describes UI semantics for assistive technology; OUI describes UI capabilities for agent technology.                                                |

---

_End of specification._
