# Changes needed outside a lane

When a session running with `WERK_LANE` needs a change it isn't allowed to make (`openapi.yaml`, migrations, another module's exports), it records it here. A session without a lane makes the change and moves it to **Done**. See `docs/lanes.md`.

Format:
```
### [lane] short title
- File(s): openapi.yaml / migrations / modules/<x>/index.ts
- Change: exact field/endpoint/function needed
- Why: what it blocks
- Stub used meanwhile:
```

## Open

## Done
