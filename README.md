# animus-subject-who-gho-indicators

Animus subject backend for World Health Organization Global Health Observatory indicators.

The plugin queries the WHO GHO OData indicator catalog, maps indicators into Animus subjects, and supports local filtering by status, assignee, labels, update time, language, code prefix, and text query.

## Configuration

All settings are optional.

| Environment variable | Description |
| --- | --- |
| `WHO_GHO_INDICATOR_QUERY` | Indicator-name search. Defaults to `Life`. |
| `WHO_GHO_LANGUAGE` | GHO language filter. Defaults to `EN`. |
| `WHO_GHO_CODE_PREFIX` | Local indicator-code prefix filter applied after fetch. |
| `WHO_GHO_API_URL` | API base URL. Defaults to `https://ghoapi.azureedge.net/api`. |
| `WHO_GHO_LOCAL_QUERY` | Local text query applied after fetch. |
| `WHO_GHO_LIMIT` | Maximum indicators to fetch, 1-250. Defaults to `50`. |

## Development

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```

## Install

```bash
animus plugin install launchapp-dev/animus-subject-who-gho-indicators
```
