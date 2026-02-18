// engine/requestSchemaEnhancer.js
function enhanceRequestFields(fields, modelCode = "") {
  return fields.map(f => {
    let format;

    if (/email/i.test(f.name) || /@IsEmail/.test(modelCode))
      format = "email";
    if (/uuid|id/i.test(f.name))
      format = "uuid";
    if (/date|At$/i.test(f.name))
      format = "date-time";

    const optional =
      f.name.includes("?") ||
      /@IsOptional/.test(modelCode) ||
      /default\s*=/.test(modelCode);

    return {
      ...f,
      required: !optional,
      ...(format ? { format } : {})
    };
  });
}

module.exports = { enhanceRequestFields };
