# Typesense marketplace search — setup and rollout

This change adds an optional Typesense search backend. Firestore remains the source of truth.

## Indexed data

- Public product listings from `items` with `status == "active"`.
- Public professional services from `services` with `status == "ACTIVE"`.
- Searchable fields: title, description, category, commune, province, locality and provider name.
- Product price is indexed as `priceCDF`; service price is retained as a display label.
- Phone numbers, email addresses, user profiles, identity documents and private account data are never indexed.

## Required Typesense configuration

Create a Typesense cluster and keep its admin API key private. Configure these Firebase Functions parameters:

- Secret: `TYPESENSE_API_KEY`
- String: `TYPESENSE_HOST` (hostname only, without protocol or path)
- String: `TYPESENSE_PORT` (normally `443` for hosted HTTPS)
- String: `TYPESENSE_PROTOCOL` (normally `https`)

Set the secret with Firebase CLI before deploying Functions:

```sh
firebase functions:secrets:set TYPESENSE_API_KEY --project bilocost-a8136
```

Set the non-secret parameters in `functions/.env.bilocost-a8136` (this file must remain local and must never be committed):

```dotenv
TYPESENSE_HOST=your-cluster-host
TYPESENSE_PORT=443
TYPESENSE_PROTOCOL=https
```

The host is the cluster hostname only, without `https://` or a path. For GitHub Actions deployment, provide the same values through protected repository secrets/variables and create this environment file in the workflow before running `firebase deploy`. Do not print the secret in workflow logs or commit a populated `.env` file.

## Functions added

- `searchBilocostMarketplace`: callable search endpoint; accepts `query`, optional `type` (`all`, `products`, `services`) and optional `limit`.
- `syncTypesenseItem` and `syncTypesenseService`: Firestore write triggers that upsert active records and remove inactive/deleted records.
- `rebuildTypesenseMarketplaceIndex`: administrator-only initial/recovery indexing callable.

The first indexing run is manual: after configuring the Typesense cluster and deploying Functions, invoke `rebuildTypesenseMarketplaceIndex` as a Firebase Auth user with the `admin: true` custom claim.

## Rollout safety

This backend does not replace the current client-side search and does not change the storefront UI. The existing Firestore-backed experience remains in place until the callable has been configured, populated and tested. Do not expose the Typesense admin key in browser or Android code.

Boost ranking and Gemini query interpretation are intentionally not included yet. The current source does not establish a reliable, consistent product boost-expiry field, so paid placement must not be guessed or fabricated.
