# Interface do LeadFlow v11

Execute a partir da raiz com Node.js 22 LTS ou superior.

```sh
npm --prefix frontend ci
npm --prefix frontend run build
```

Em desenvolvimento, execute `python -m leadflow_agent api` e `npm --prefix frontend run dev` em terminais separados. O Vite encaminha as requisições de /api/v1 ao servidor local. Consulte [README](../README.md).

A navegação é definida em src/lib/navigation.ts, os agrupamentos comerciais em src/lib/stages.ts e a paleta em src/styles/tokens.css. A ilustração vetorial do escritório usa cores próprias.
