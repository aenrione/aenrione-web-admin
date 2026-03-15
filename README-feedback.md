# Feedback System — Blog Post Analysis

Sistema de feedback SQLite para analizar y mejorar posts del blog.

## Archivos

| Archivo | Descripción |
|---------|-------------|
| `init_db.py` | Inicializa `feedback.db` (idempotente) |
| `feedback-cli.py` | CLI principal de gestión |
| `feedback.db` | Base de datos SQLite (generada) |

## Setup rápido

```bash
cd ~/aenrione-web-admin
python3 init_db.py
```

## Comandos CLI

### Registrar un post
```bash
python3 feedback-cli.py add-post <slug> "<title>" <url>

# Ejemplo:
python3 feedback-cli.py add-post mi-primer-post "Mi Primer Post" https://aenrione.com/blog/mi-primer-post
```

### Agregar feedback
```bash
python3 feedback-cli.py add-feedback <slug> <category> <severity> "<note>" ["<suggestion>"]

# Categorías: tone | redundancy | structure | engagement | humanness | other
# Severidades: low | medium | high

# Ejemplo:
python3 feedback-cli.py add-feedback mi-primer-post tone high "El tono es demasiado formal" "Usar lenguaje más coloquial"
```

### Agregar una review general
```bash
python3 feedback-cli.py add-review <slug> <score 1-10> "<summary>"

# Ejemplo:
python3 feedback-cli.py add-review mi-primer-post 7 "Buen contenido pero falta estructura"
```

### Listar posts
```bash
python3 feedback-cli.py list-posts
```

### Ver feedback completo de un post
```bash
python3 feedback-cli.py show <slug>
```

### Reporte general
```bash
python3 feedback-cli.py report
```

### Exportar todo a JSON
```bash
python3 feedback-cli.py export-json
python3 feedback-cli.py export-json -o /tmp/mi-export.json
```

## Schema SQLite

```
posts      → slug, title, url, lang, fetched_at, content_hash
feedback   → post_id, category, severity, note, suggestion, created_by
reviews    → post_id, overall_score, summary, reviewed_by
```

## Notas

- Solo usa Python stdlib (`sqlite3`, `json`, `argparse`) — sin dependencias externas.
- La DB es idempotente: puedes correr `init_db.py` múltiples veces sin perder datos.
- El export JSON incluye timestamp automático en el nombre si no se especifica `-o`.
