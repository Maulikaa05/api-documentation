"use strict";
/**
 * bodySchemaExtractor.js
 * Enhanced request body extraction with full type inference, enums, defaults, validations
 */

const TYPE_HINTS = {
  email: { type: "string", format: "email", example: "user@example.com" },
  mail: { type: "string", format: "email", example: "user@example.com" },
  password: { type: "string", format: "password", minLength: 8, example: "mypassword123" },
  pass: { type: "string", format: "password", minLength: 8 },
  secret: { type: "string", format: "password" },
  token: { type: "string", example: "eyJhbGciOiJIUzI1NiJ9..." },
  phone: { type: "string", pattern: "^\\+?[1-9]\\d{1,14}$", example: "+14155552671" },
  mobile: { type: "string", pattern: "^\\+?[1-9]\\d{1,14}$" },
  url: { type: "string", format: "uri", example: "https://example.com" },
  link: { type: "string", format: "uri" },
  href: { type: "string", format: "uri" },
  image: { type: "string", format: "uri", example: "https://example.com/image.jpg" },
  avatar: { type: "string", format: "uri" },
  photo: { type: "string", format: "uri" },
  bio: { type: "string", example: "A short biography" },
  description: { type: "string", example: "A detailed description" },
  body: { type: "string", example: "Content body text" },
  content: { type: "string" },
  text: { type: "string" },
  message: { type: "string" },
  title: { type: "string", example: "A sample title" },
  name: { type: "string", example: "John Doe" },
  username: { type: "string", example: "johndoe", minLength: 3, maxLength: 50 },
  first_name: { type: "string", example: "John" },
  last_name: { type: "string", example: "Doe" },
  slug: { type: "string", pattern: "^[a-z0-9-]+$", example: "my-resource" },
  tag: { type: "string", example: "javascript" },
  tags: { type: "array", items: { type: "string" }, example: ["javascript", "web"] },
  tag_list: { type: "array", items: { type: "string" } },
  tagList: { type: "array", items: { type: "string" } },
  age: { type: "integer", minimum: 0, maximum: 150, example: 25 },
  count: { type: "integer", minimum: 0, example: 10 },
  quantity: { type: "integer", minimum: 0 },
  amount: { type: "number", minimum: 0, example: 99.99 },
  price: { type: "number", minimum: 0, example: 29.99 },
  total: { type: "number", minimum: 0 },
  score: { type: "number", minimum: 0, maximum: 100 },
  rating: { type: "integer", minimum: 1, maximum: 5, example: 4 },
  limit: { type: "integer", minimum: 1, maximum: 100, default: "20" },
  offset: { type: "integer", minimum: 0, default: "0" },
  page: { type: "integer", minimum: 1, default: "1" },
  size: { type: "integer", minimum: 1, maximum: 100, default: "20" },
  active: { type: "boolean", example: true },
  enabled: { type: "boolean", example: true },
  published: { type: "boolean", example: false },
  is_active: { type: "boolean" },
  is_enabled: { type: "boolean" },
  is_published: { type: "boolean" },
  created_at: { type: "string", format: "date-time", example: "2024-01-15T10:30:00Z" },
  updated_at: { type: "string", format: "date-time" },
  deleted_at: { type: "string", format: "date-time", nullable: true },
  date: { type: "string", format: "date", example: "2024-01-15" },
  birthday: { type: "string", format: "date" },
  role: { type: "string", enum: ["admin", "user", "moderator"], example: "user" },
  gender: { type: "string", enum: ["male", "female", "other", "prefer_not_to_say"] },
  language: { type: "string", example: "en", minLength: 2, maxLength: 5 },
  locale: { type: "string", example: "en-US" },
  timezone: { type: "string", example: "America/New_York" },
  currency: { type: "string", example: "USD", minLength: 3, maxLength: 3 },
  country: { type: "string", example: "US", minLength: 2, maxLength: 2 },
  address: { type: "string", example: "123 Main St" },
  city: { type: "string", example: "New York" },
  state: { type: "string", example: "NY" },
  zip: { type: "string", example: "10001" },
  postal_code: { type: "string", example: "10001" },
};

function inferFieldType(fieldName) {
  const n = (fieldName || "").toLowerCase();
  if (TYPE_HINTS[n]) return { ...TYPE_HINTS[n] };
  if (n.endsWith("_id") || (n.endsWith("id") && n.length > 2) || n.endsWith("_uuid")) {
    return { type: "string", format: "uuid", example: "550e8400-e29b-41d4-a716-446655440000" };
  }
  if (n.endsWith("_at") || n.includes("datetime") || (n.endsWith("time") && n !== "runtime")) {
    return { type: "string", format: "date-time", example: "2024-01-15T10:30:00Z" };
  }
  if (n.endsWith("date") || n.startsWith("date_")) {
    return { type: "string", format: "date", example: "2024-01-15" };
  }
  if (n.startsWith("is_") || n.startsWith("has_") || n.endsWith("_flag") || n.endsWith("_bool")) {
    return { type: "boolean" };
  }
  if (n.endsWith("_count") || n.endsWith("_num") || n.endsWith("_number") || n.endsWith("_qty")) {
    return { type: "integer", minimum: 0 };
  }
  if (n.endsWith("_url") || n.endsWith("_link") || n.endsWith("_href") || n.endsWith("_uri")) {
    return { type: "string", format: "uri" };
  }
  if (n.endsWith("_email") || n.startsWith("email_")) {
    return { type: "string", format: "email" };
  }
  if (n.endsWith("_price") || n.endsWith("_amount") || n.endsWith("_cost") || n.endsWith("_fee")) {
    return { type: "number", minimum: 0 };
  }
  return { type: "string" };
}

function detectEnumValues(code, fieldName) {
  const fn = fieldName.toUpperCase();
  const patterns = [
    // ['val1','val2'].includes(fieldName)
    new RegExp(`\\[([^\\]]+)\\]\\.includes\\s*\\(\\s*(?:req\\.body\\.)?${fieldName}\\s*\\)`, "i"),
    // VALID_FIELDNAME or FIELDNAME_VALUES = [...]
    new RegExp(`(?:VALID_${fn}S?|${fn}S?_(?:VALUES|OPTIONS|TYPES|LIST|ENUM))\\s*=\\s*\\[([^\\]]+)\\]`, "i"),
    // anyVar = ['val1','val2'] followed by anyVar.includes(fieldName)
    new RegExp(`(\\w+)\\s*=\\s*\\[([^\\]]+)\\][^;\\n]*\\n[^;\\n]*\\1\\.includes\\s*\\(\\s*(?:req\\.body\\.)?${fieldName}`, "i"),
    // VALID_STATUSES (plural) for status (singular) - common pattern
    new RegExp(`(?:VALID_${fn.replace(/S$/, "")}S|VALID_${fn})\\s*=\\s*\\[([^\\]]+)\\]`, "i"),
    // enum FieldEnum { Val1, Val2 }
    new RegExp(`enum\\s+\\w*${fn}\\w*\\s*\\{([^}]+)\\}`, "i"),
  ];
  for (const rx of patterns) {
    const m = rx.exec(code);
    if (m) {
      // Get last capture group that has the values
      const raw = m[m.length - 1] || "";
      const vals = raw.match(/['"`]([^'"`]+)['"`]/g);
      if (vals && vals.length >= 2) return vals.map(v => v.replace(/['"`]/g, "")).filter(Boolean);
    }
  }
  
  // General: find any array variable that's used with .includes(fieldName)
  const includesRx = new RegExp(`(\\w+)\\.includes\\s*\\(\\s*(?:req\\.body\\.)?${fieldName}\\s*\\)`, "gi");
  let incM;
  while ((incM = includesRx.exec(code)) !== null) {
    const varName = incM[1];
    const varDefRx = new RegExp(`${varName}\\s*=\\s*\\[([^\\]]+)\\]`);
    const varDef = code.match(varDefRx);
    if (varDef) {
      const vals = varDef[1].match(/['"`]([^'"`]+)['"`]/g);
      if (vals && vals.length >= 2) return vals.map(v => v.replace(/['"`]/g, "")).filter(Boolean);
    }
  }

  // Detect from equality checks: if (x === 'a' || x === 'b')
  const eqRx = new RegExp(`(?:req\\.body\\.)?${fieldName}\\s*===\\s*['"\`]([^'"\`]+)['"\`]`, "gi");
  const enumVals = [];
  let em;
  while ((em = eqRx.exec(code)) !== null) {
    if (!enumVals.includes(em[1])) enumVals.push(em[1]);
  }
  if (enumVals.length >= 2) return enumVals;
  return null;
}

function isFieldRequired(code, fieldName) {
  const patterns = [
    new RegExp(`if\\s*\\(!\\s*(?:req\\.body\\.)?${fieldName}[^&|)]*\\)`, "i"),
    new RegExp(`${fieldName}.*\\.required\\s*\\(`, "i"),
    new RegExp(`body\\s*\\(\\s*['"]${fieldName}['"]\\s*\\).*notEmpty`, "i"),
    new RegExp(`['"]${fieldName}['"].*notEmpty`, "i"),
    new RegExp(`check\\s*\\(\\s*['"]${fieldName}['"]\\s*\\)`, "i"),
    new RegExp(`Joi\\.object.*${fieldName}.*required`, "is"),
    new RegExp(`${fieldName}\\s*:\\s*z\\.\\w+.*\\.min`, "i"),
  ];
  return patterns.some(rx => rx.test(code));
}

function detectLengthConstraints(code, fieldName) {
  const result = {};
  const minLenM = code.match(new RegExp(`${fieldName}.*\\bmin(?:Length|Len)?\\s*[:(,\\[]\\s*(\\d+)`, "i"));
  const maxLenM = code.match(new RegExp(`${fieldName}.*\\bmax(?:Length|Len)?\\s*[:(,\\[]\\s*(\\d+)`, "i"));
  if (minLenM) result.minLength = parseInt(minLenM[1]);
  if (maxLenM) result.maxLength = parseInt(maxLenM[1]);
  return result;
}

function detectDefaultValue(code, fieldName) {
  const m = code.match(new RegExp(`(?:req\\.body\\.)?${fieldName}\\s*(?:\\?\\?|\\|\\|)\\s*['"]?([\\w.-]+)['"]?`, "i"));
  if (m && m[1] && !["undefined", "null", "false", "0", "true"].includes(m[1])) {
    return m[1].replace(/['"]/g, "");
  }
  return undefined;
}

function extractBodyFieldsFromDestructuring(code) {
  const fields = new Set();
  const regex = /\{([^}]+)\}\s*=\s*req\.body/g;
  let m;
  while ((m = regex.exec(code)) !== null) {
    m[1].split(",").map(s => s.trim()).filter(Boolean).forEach(item => {
      const field = item.split(":")[0].trim().replace(/^\.\.\./, "");
      if (field && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(field)) fields.add(field);
    });
  }
  return [...fields];
}

function extractBodyFieldsFromDirectAccess(code) {
  const fields = new Set();
  const regex = /req\.body\.([a-zA-Z_][a-zA-Z0-9_.]*)/g;
  let m;
  while ((m = regex.exec(code)) !== null) {
    if (m[1] && !/^\d/.test(m[1])) fields.add(m[1]);
  }
  return [...fields];
}

/**
 * Main: extract and enrich request body schema from Express handler code
 */
function extractRequestBodySchema(code) {
  const fromDestructure = extractBodyFieldsFromDestructuring(code);
  const fromDirect = extractBodyFieldsFromDirectAccess(code);
  const allFieldNames = [...new Set([...fromDestructure, ...fromDirect])];

  return allFieldNames
    .filter(f => f && /^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(f) && !["constructor", "prototype", "then", "catch"].includes(f))
    .map(fieldPath => {
      const fieldName = fieldPath.split(".").pop();
      const typeHint = inferFieldType(fieldName);

      const field = {
        name: fieldPath,
        type: typeHint.type || "string",
        required: isFieldRequired(code, fieldName),
        nullable: false,
      };

      // Apply type hints
      if (typeHint.format !== undefined)   field.format = typeHint.format;
      if (typeHint.example !== undefined)  field.example = typeHint.example;
      if (typeHint.pattern !== undefined)  field.pattern = typeHint.pattern;
      if (typeHint.minLength !== undefined) field.minLength = typeHint.minLength;
      if (typeHint.maxLength !== undefined) field.maxLength = typeHint.maxLength;
      if (typeHint.minimum !== undefined)  field.minimum = typeHint.minimum;
      if (typeHint.maximum !== undefined)  field.maximum = typeHint.maximum;
      if (typeHint.default !== undefined)  field.default = typeHint.default;
      if (typeHint.enum)    field.enum = typeHint.enum;
      if (typeHint.items)   field.items = typeHint.items;
      if (typeHint.nullable) field.nullable = true;

      // Override with code-detected enum
      if (!field.enum) {
        const detectedEnum = detectEnumValues(code, fieldName);
        if (detectedEnum) { field.enum = detectedEnum; }
      }

      // Override with code-detected length constraints
      const constraints = detectLengthConstraints(code, fieldName);
      Object.assign(field, constraints);

      // Detect default value
      const defaultVal = detectDefaultValue(code, fieldName);
      if (defaultVal !== undefined) {
        field.default = defaultVal;
        field.required = false;
      }

      // Generate description
      field.description = fieldName
        .replace(/_/g, " ")
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .toLowerCase()
        .replace(/^\w/, c => c.toUpperCase());

      return field;
    });
}

module.exports = { extractRequestBodySchema, inferFieldType, detectEnumValues };
