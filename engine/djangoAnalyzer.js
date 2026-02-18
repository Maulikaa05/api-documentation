"use strict";
/**
 * djangoAnalyzer.js
 *
 * Deep analysis of Django projects:
 * - Parses Django ORM models (fields + types)
 * - Links models to views/viewsets
 * - Extracts serializer fields
 * - Detects DRF filters (FilterSet, SearchFilter, OrderingFilter)
 * - Generates realistic response examples from model fields
 * - Detects pagination
 * - Infers query parameters from filter/viewset classes
 */

const fs   = require("fs");
const path = require("path");

function readFile(p) { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } }

function findFiles(dir, pattern) {
  const results = [];
  try {
    const walk = (d) => {
      const entries = fs.readdirSync(d, { withFileTypes: true });
      for (const e of entries) {
        const full = path.join(d, e.name);
        if (e.isDirectory() && !/(node_modules|\.git|__pycache__|\.venv|venv|migrations)/.test(e.name)) {
          walk(full);
        } else if (e.isFile() && pattern.test(e.name)) {
          results.push(full);
        }
      }
    };
    walk(dir);
  } catch {}
  return results;
}

// ─── DJANGO FIELD TYPE MAPPING ────────────────────────────────────────────────
const DJANGO_FIELD_MAP = {
  CharField:        { type: "string" },
  TextField:        { type: "string", format: "text" },
  SlugField:        { type: "string", format: "slug", pattern: "^[-a-zA-Z0-9_]+$" },
  URLField:         { type: "string", format: "uri" },
  EmailField:       { type: "string", format: "email" },
  UUIDField:        { type: "string", format: "uuid" },
  IntegerField:     { type: "integer" },
  PositiveIntegerField: { type: "integer", minimum: 0 },
  BigIntegerField:  { type: "integer", format: "int64" },
  FloatField:       { type: "number", format: "float" },
  DecimalField:     { type: "number", format: "decimal" },
  BooleanField:     { type: "boolean" },
  NullBooleanField: { type: "boolean", nullable: true },
  DateField:        { type: "string", format: "date" },
  DateTimeField:    { type: "string", format: "date-time" },
  TimeField:        { type: "string", format: "time" },
  DurationField:    { type: "string", format: "duration" },
  JSONField:        { type: "object" },
  ArrayField:       { type: "array" },
  FileField:        { type: "string", format: "binary" },
  ImageField:       { type: "string", format: "binary" },
  ForeignKey:       { type: "integer", description: "Foreign key (ID)" },
  OneToOneField:    { type: "integer", description: "One-to-one reference (ID)" },
  ManyToManyField:  { type: "array", items: { type: "integer" }, description: "List of related IDs" },
  GenericIPAddressField: { type: "string", format: "ipv4" },
  PositiveSmallIntegerField: { type: "integer", minimum: 0, maximum: 32767 },
  SmallIntegerField: { type: "integer", minimum: -32768, maximum: 32767 },
};

// Realistic example values by field name heuristics
function exampleForField(name, fieldType) {
  const n = name.toLowerCase();
  if (n === "id")          return 1;
  if (n.endsWith("_id"))   return 1;
  if (n === "uuid")        return "550e8400-e29b-41d4-a716-446655440000";
  if (n.includes("email")) return "user@example.com";
  if (n.includes("username") || n === "user") return "johndoe";
  if (n.includes("title"))  return "Sample Title";
  if (n.includes("name") && !n.includes("file")) return "Example Name";
  if (n.includes("slug"))   return "sample-slug";
  if (n.includes("url") || n.includes("link")) return "https://example.com";
  if (n.includes("phone"))  return "+1-555-0100";
  if (n === "content" || n === "body" || n === "description") return "This is a sample text content.";
  if (n.includes("count") || n.includes("num") || n.includes("total")) return 42;
  if (n.includes("price") || n.includes("amount") || n.includes("cost")) return 29.99;
  if (n.includes("created") || n.includes("updated") || n.includes("at") || fieldType === "date-time") return "2024-01-15T10:30:00Z";
  if (n.includes("date") || fieldType === "date") return "2024-01-15";
  if (n.includes("active") || n.includes("enabled") || n.includes("is_")) return true;
  if (n.includes("tags")) return ["python", "django"];
  if (n.includes("status")) return "active";
  if (n.includes("type")) return "default";
  if (n.includes("image") || n.includes("photo") || n.includes("avatar")) return "https://example.com/image.jpg";
  if (n.includes("token")) return "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...";
  if (fieldType === "integer") return 1;
  if (fieldType === "number") return 1.0;
  if (fieldType === "boolean") return false;
  if (fieldType === "array") return [];
  return "string";
}

// ─── PARSE DJANGO MODELS ──────────────────────────────────────────────────────
function parseDjangoModels(rootDir) {
  const models = {};
  const modelFiles = findFiles(rootDir, /models\.py$|models\/__init__\.py$|models\/\w+\.py$/);

  modelFiles.forEach(fp => {
    const code = readFile(fp);

    // Match class ModelName(models.Model): or class ModelName(BaseModel):
    const classRx = /class\s+(\w+)\s*\(\s*(?:models\.Model|AbstractBaseUser|AbstractUser|BaseModel|TimestampedModel|UUIDModel|[A-Z]\w+)\s*\)\s*:\s*\n((?:[ \t]+[^\n]+\n?)*)/g;
    let m;
    while ((m = classRx.exec(code)) !== null) {
      const modelName = m[1];
      if (["Meta", "Migration", "Admin"].includes(modelName)) continue;

      const body = m[2];
      const fields = [];

      // Parse each field line: field_name = models.FieldType(...)
      const fieldRx = /[ \t]+(\w+)\s*=\s*models\.(\w+)\s*\(([^)]*)\)/g;
      let fm;
      while ((fm = fieldRx.exec(body)) !== null) {
        const fieldName = fm[1];
        const djangoType = fm[2];
        const args = fm[3];

        if (["class", "objects", "Meta", "DoesNotExist"].includes(fieldName)) continue;

        const typeInfo = DJANGO_FIELD_MAP[djangoType] || { type: "string" };
        const isNullable = /null\s*=\s*True/i.test(args);
        const isBlank = /blank\s*=\s*True/i.test(args);
        const maxLengthM = args.match(/max_length\s*=\s*(\d+)/);
        const verboseM = args.match(/verbose_name\s*=\s*['"]([^'"]+)['"]/);
        const helpM = args.match(/help_text\s*=\s*['"]([^'"]+)['"]/);

        const field = {
          name: fieldName,
          type: typeInfo.type,
          required: !isNullable && !isBlank,
          nullable: isNullable,
          description: verboseM ? verboseM[1] : helpM ? helpM[1] : fieldName.replace(/_/g, " "),
          example: exampleForField(fieldName, typeInfo.type),
        };
        if (typeInfo.format)  field.format = typeInfo.format;
        if (typeInfo.pattern) field.pattern = typeInfo.pattern;
        if (typeInfo.minimum !== undefined) field.minimum = typeInfo.minimum;
        if (typeInfo.maximum !== undefined) field.maximum = typeInfo.maximum;
        if (maxLengthM) field.maxLength = parseInt(maxLengthM[1]);
        if (isNullable) field.nullable = true;

        // auto_now / auto_now_add → read only
        if (/auto_now|auto_now_add/.test(args)) {
          field.readOnly = true;
          field.required = false;
        }

        fields.push(field);
      }

      // Add implicit 'id' field if not found
      if (fields.length > 0 && !fields.find(f => f.name === "id")) {
        fields.unshift({ name: "id", type: "integer", required: false, readOnly: true, description: "Primary key", example: 1 });
      }

      if (fields.length > 0) {
        models[modelName] = fields;
        console.log(`📦 Django model: ${modelName} (${fields.length} fields)`);
      }
    }
  });

  return models;
}

// ─── PARSE SERIALIZERS ────────────────────────────────────────────────────────
function parseSerializers(rootDir) {
  const serializers = {};
  const serFiles = findFiles(rootDir, /serializers?\.py$/);

  serFiles.forEach(fp => {
    const code = readFile(fp);

    // class ArticleSerializer(serializers.ModelSerializer):
    const classRx = /class\s+(\w+Serializer)\s*\([^)]*\)\s*:\s*\n((?:[ \t]+[^\n]+\n?)*)/g;
    let m;
    while ((m = classRx.exec(code)) !== null) {
      const serName = m[1];
      const body = m[2];

      // Find Meta.model
      const modelM = body.match(/model\s*=\s*(\w+)/);
      const modelName = modelM ? modelM[1] : null;

      // Find Meta.fields
      const fieldsM = body.match(/fields\s*=\s*(?:\[([^\]]+)\]|'__all__'|"__all__")/);
      let fieldList = [];
      if (fieldsM) {
        if (fieldsM[0].includes("__all__")) {
          fieldList = ["__all__"];
        } else {
          fieldList = (fieldsM[1].match(/['"]([^'"]+)['"]/g) || []).map(s => s.replace(/['"]/g, ""));
        }
      }

      // Find Meta.read_only_fields
      const readOnlyM = body.match(/read_only_fields\s*=\s*\[([^\]]+)\]/);
      const readOnlyFields = readOnlyM
        ? (readOnlyM[1].match(/['"]([^'"]+)['"]/g) || []).map(s => s.replace(/['"]/g, ""))
        : [];

      serializers[serName] = { modelName, fields: fieldList, readOnlyFields };
    }
  });

  return serializers;
}

// ─── DETECT FILTER PARAMS ─────────────────────────────────────────────────────
function detectFilterParams(rootDir, viewCode) {
  const params = [];
  const allCode = viewCode || "";

  // Standard pagination params
  if (/PageNumberPagination|LimitOffsetPagination|CursorPagination/i.test(allCode)) {
    params.push(
      { name: "page", type: "integer", required: false, default: "1", description: "Page number for pagination", example: 1 },
      { name: "page_size", type: "integer", required: false, default: "20", maximum: 100, description: "Number of items per page (max 100)", example: 20 }
    );
  } else {
    // Django REST framework default pagination
    params.push(
      { name: "page", type: "integer", required: false, default: "1", description: "Page number", example: 1 }
    );
  }

  // SearchFilter
  if (/SearchFilter|search_fields/i.test(allCode)) {
    params.push({ name: "search", type: "string", required: false, description: "Search across text fields", example: "keyword" });
  }

  // OrderingFilter
  if (/OrderingFilter|ordering_fields/i.test(allCode)) {
    params.push({ name: "ordering", type: "string", required: false, description: "Field to sort by (prefix with - for descending)", example: "-created_at" });
  }

  // Extract filter_fields / filterset_fields
  const filterFieldsM = allCode.match(/filter(?:set)?_fields\s*=\s*(?:\[([^\]]+)\]|{([^}]+)})/);
  if (filterFieldsM) {
    const raw = filterFieldsM[1] || filterFieldsM[2] || "";
    const fields = (raw.match(/['"]([^'"]+)['"]/g) || []).map(s => s.replace(/['"]/g, ""));
    fields.forEach(f => {
      if (!params.find(p => p.name === f)) {
        params.push({ name: f, type: "string", required: false, description: `Filter by ${f.replace(/_/g, " ")}`, example: f.includes("id") ? "1" : "value" });
      }
    });
  }

  // Extract search_fields as extra filter hints
  const searchFieldsM = allCode.match(/search_fields\s*=\s*\[([^\]]+)\]/);
  if (searchFieldsM) {
    const raw = searchFieldsM[1];
    const fields = (raw.match(/['"]([^'"]+)['"]/g) || []).map(s => s.replace(/['"'=^]/g, ""));
    // Already added search param above, just note what fields are searched
  }

  return params;
}

// ─── DETECT VIEW → MODEL LINK ─────────────────────────────────────────────────
function linkViewToModel(viewName, allCode, djangoModels) {
  // Try queryset = ModelName.objects.
  const qsM = allCode.match(/queryset\s*=\s*(\w+)\.objects/);
  if (qsM && djangoModels[qsM[1]]) return qsM[1];

  // Try serializer_class = ModelNameSerializer
  const serM = allCode.match(/serializer_class\s*=\s*(\w+)Serializer/);
  if (serM && djangoModels[serM[1]]) return serM[1];

  // Try get_queryset returning ModelName
  const getQsM = allCode.match(/return\s+(\w+)\.objects/);
  if (getQsM && djangoModels[getQsM[1]]) return getQsM[1];

  // Infer from view name: BlogListView → Blog model
  const viewBase = viewName.replace(/(?:List|Detail|Create|Update|Delete|Retrieve|API|View|ViewSet|Endpoint)$/i, "");
  if (djangoModels[viewBase]) return viewBase;

  // Try singular: BlogsView → Blog
  if (viewBase.endsWith("s") && djangoModels[viewBase.slice(0, -1)]) return viewBase.slice(0, -1);

  return null;
}

// ─── GENERATE RESPONSE EXAMPLE FROM MODEL ─────────────────────────────────────
function generateResponseExample(modelName, fields, method, hasPathParam) {
  if (!fields || !fields.length) return null;

  const singleObj = {};
  fields.forEach(f => {
    singleObj[f.name] = f.example !== undefined ? f.example : exampleForField(f.name, f.type);
  });

  const isListEndpoint = method === "GET" && !hasPathParam;

  if (isListEndpoint) {
    return {
      count: 42,
      next: `http://localhost:8000/api/?page=2`,
      previous: null,
      results: [singleObj],
    };
  }

  return singleObj;
}

// ─── ENRICH DJANGO ROUTES ─────────────────────────────────────────────────────
/**
 * Take routes extracted by universalExtractor and enrich them with:
 * - Linked model fields → response schema
 * - Query parameters (pagination, filters, search)
 * - Better summaries and descriptions
 * - Actual response examples
 */
function enrichDjangoRoutes(routes, rootDir) {
  console.log("\n🐍 Django deep analysis starting...");

  // 1. Parse all models
  const djangoModels = parseDjangoModels(rootDir);
  console.log(`📦 Models found: ${Object.keys(djangoModels).join(", ") || "none"}`);

  // 2. Parse serializers
  const serializers = parseSerializers(rootDir);

  // 3. Read all Python code for filter/viewset detection
  const pyFiles = findFiles(rootDir, /\.py$/);
  const allViewCode = pyFiles
    .filter(f => /views?\.py$|viewsets?\.py$/i.test(f))
    .map(f => readFile(f))
    .join("\n");

  const hasPagination = /PageNumberPagination|LimitOffsetPagination|page_size|pagination_class/i.test(allViewCode);

  // 4. Enrich each route
  return routes.map(route => {
    const enriched = { ...route };

    // Parse path to find resource name
    const pathParts = (route.path || "").split("/").filter(Boolean);
    const resourceSegment = pathParts.find(p => !p.startsWith("{") && p !== "api");
    const resourceName = resourceSegment
      ? resourceSegment.charAt(0).toUpperCase() + resourceSegment.slice(1).replace(/-/g, "")
      : "Resource";

    // Singular for description
    const singularResource = resourceName.endsWith("s")
      ? resourceName.slice(0, -1)
      : resourceName;

    // Try to find model for this route
    const viewNameInCode = route.description || route.operationId || route.summary || "";
    const linkedModelName = linkViewToModel(viewNameInCode, allViewCode, djangoModels)
      || findModelByResourceName(resourceName, djangoModels)
      || findModelByResourceName(singularResource, djangoModels);

    const modelFields = linkedModelName ? djangoModels[linkedModelName] : null;

    // ── Smart summary & description ───────────────────────────────────────
    const hasPathParam = (route.request?.pathParams?.length > 0)
      || /\{[^}]+\}/.test(route.path || "");
    const method = (route.method || "GET").toUpperCase();

    enriched.summary = smartSummary(method, resourceName, singularResource, hasPathParam, linkedModelName);
    enriched.description = smartDescription(method, resourceName, singularResource, hasPathParam, linkedModelName, modelFields);

    // ── Query parameters ──────────────────────────────────────────────────
    if (method === "GET" && !hasPathParam) {
      // List endpoints get pagination + filter params
      const filterParams = detectFilterParams(rootDir, allViewCode);
      enriched.request = enriched.request || {};
      enriched.request.queryParams = mergeParams(enriched.request.queryParams || [], filterParams);
    }

    // ── Response schema from model ─────────────────────────────────────────
    if (modelFields && modelFields.length) {
      const example = generateResponseExample(linkedModelName, modelFields, method, hasPathParam);

      enriched.responses = buildResponses(method, modelFields, hasPathParam, example, route.auth);

      // Add model fields as request body for POST/PUT/PATCH
      if (["POST", "PUT", "PATCH"].includes(method)) {
        const writableFields = modelFields.filter(f => !f.readOnly && f.name !== "id");
        enriched.request = enriched.request || {};
        enriched.request.body = writableFields;
        enriched.requestBodyModel = linkedModelName;
      }
    }

    // ── Data model reference ───────────────────────────────────────────────
    enriched._linkedModel = linkedModelName;
    enriched._modelFields = modelFields;

    return enriched;
  });
}

// ─── HELPER: Find model by resource name ──────────────────────────────────────
function findModelByResourceName(name, models) {
  if (!name) return null;
  // Direct match
  if (models[name]) return name;
  // Case-insensitive
  const lower = name.toLowerCase();
  for (const key of Object.keys(models)) {
    if (key.toLowerCase() === lower) return key;
    if (key.toLowerCase() === lower + "s") return key;
    if (key.toLowerCase() + "s" === lower) return key;
  }
  return null;
}

// ─── HELPER: Merge query params without duplicates ────────────────────────────
function mergeParams(existing, newParams) {
  const merged = [...existing];
  newParams.forEach(p => {
    if (!merged.find(e => e.name === p.name)) {
      merged.push(p);
    }
  });
  return merged;
}

// ─── SMART SUMMARY ────────────────────────────────────────────────────────────
function smartSummary(method, resource, singular, hasPathParam, modelName) {
  // Prefer model name for better naming: "BlogPost" → "Blog Posts" / "Blog Post"
  let displayPlural = resource;
  let displaySingular = singular;
  if (modelName) {
    // Convert CamelCase to words: "BlogPost" → "Blog Post"
    const words = modelName.replace(/([a-z])([A-Z])/g, "$1 $2");
    displaySingular = words;
    displayPlural = words + "s";
  }
  if (method === "GET" && !hasPathParam) return `List ${displayPlural}`;
  if (method === "GET" && hasPathParam)  return `Get ${displaySingular} by ID`;
  if (method === "POST")   return `Create ${displaySingular}`;
  if (method === "PUT")    return `Update ${displaySingular}`;
  if (method === "PATCH")  return `Partially Update ${displaySingular}`;
  if (method === "DELETE") return `Delete ${displaySingular}`;
  return `${method} ${displayPlural}`;
}

// ─── SMART DESCRIPTION ────────────────────────────────────────────────────────
function smartDescription(method, resource, singular, hasPathParam, modelName, modelFields) {
  const r = modelName || singular;
  const fieldList = modelFields ? modelFields.slice(0, 5).map(f => f.name).join(", ") : "";
  const fieldNote = fieldList ? ` Each ${singular.toLowerCase()} includes: ${fieldList}${modelFields.length > 5 ? ", and more" : ""}.` : "";

  if (method === "GET" && !hasPathParam) {
    return `Returns a paginated list of ${resource.toLowerCase()} with support for filtering, searching, and sorting.${fieldNote}`;
  }
  if (method === "GET" && hasPathParam) {
    return `Retrieves a single ${singular.toLowerCase()} by its unique identifier.${fieldNote}`;
  }
  if (method === "POST") {
    return `Creates a new ${singular.toLowerCase()} with the provided data. Returns the created resource with its assigned ID.`;
  }
  if (method === "PUT") {
    return `Replaces all fields of an existing ${singular.toLowerCase()}. All required fields must be provided.`;
  }
  if (method === "PATCH") {
    return `Partially updates an existing ${singular.toLowerCase()}. Only include fields you want to change.`;
  }
  if (method === "DELETE") {
    return `Permanently deletes the specified ${singular.toLowerCase()}. This action cannot be undone.`;
  }
  return `${method} operation on ${resource.toLowerCase()}.`;
}

// ─── BUILD RESPONSES ──────────────────────────────────────────────────────────
function buildResponses(method, modelFields, hasPathParam, example, auth) {
  const responses = [];
  const isListEndpoint = method === "GET" && !hasPathParam;

  // Success response
  const successCode = method === "POST" ? "201" : method === "DELETE" ? "204" : "200";
  const successDesc = method === "POST" ? "Created successfully"
    : method === "DELETE" ? "Deleted successfully"
    : isListEndpoint ? "Paginated list of results"
    : "Resource retrieved successfully";

  if (method !== "DELETE") {
    responses.push({
      code: successCode,
      description: successDesc,
      schema: example,
    });
  } else {
    responses.push({ code: "204", description: "No content — resource deleted successfully", schema: null });
  }

  // Error responses
  if (auth === "required" || auth) {
    responses.push({ code: "401", description: "Unauthorized — authentication credentials were not provided or are invalid", schema: { detail: "Authentication credentials were not provided." } });
    responses.push({ code: "403", description: "Forbidden — you do not have permission to perform this action", schema: { detail: "You do not have permission to perform this action." } });
  }

  if (["PUT", "PATCH", "POST"].includes(method)) {
    responses.push({ code: "400", description: "Bad Request — invalid or missing fields", schema: { field_name: ["This field is required."] } });
  }

  if (hasPathParam || ["PUT", "PATCH", "DELETE", "GET"].includes(method)) {
    responses.push({ code: "404", description: "Not Found — the requested resource does not exist", schema: { detail: "Not found." } });
  }

  return responses;
}

// ─── EXPORT MODELS ────────────────────────────────────────────────────────────
function extractDjangoModels(rootDir) {
  return parseDjangoModels(rootDir);
}

module.exports = {
  enrichDjangoRoutes,
  extractDjangoModels,
  parseDjangoModels,
  parseSerializers,
  detectFilterParams,
  generateResponseExample,
};
