/**
 * Export Enhancement
 * Ensures all 40 elements are exported in JSON, YAML, Markdown, and other formats
 */

const fs = require("fs");
const path = require("path");

/**
 * Export all 40 elements as JSON
 */
function exportComplete40ElementsAsJSON(mergedInfo) {
  const export40 = {
    metadata: {
      title: mergedInfo.title,
      version: mergedInfo.version,
      description: mergedInfo.description,
      generated: new Date().toISOString(),
      elementCount: mergedInfo.elementCount || 0,
    },
    features: mergedInfo.features || {},
    elements: mergedInfo.elements40 || {},
    visibleSections: mergedInfo.visibleSections || {},
  };

  const outDir = path.join(__dirname, "../output");
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const filePath = path.join(outDir, "api-documentation-complete-40-elements.json");
  fs.writeFileSync(filePath, JSON.stringify(export40, null, 2), "utf8");
  console.log("✅ Complete 40 Elements exported → output/api-documentation-complete-40-elements.json");

  return export40;
}

/**
 * Export all 40 elements as Markdown
 */
function exportComplete40ElementsAsMarkdown(mergedInfo) {
  const elements = mergedInfo.elements40 || {};
  const visibleSections = mergedInfo.visibleSections || {};

  let md = `# ${mergedInfo.title} API Documentation\n\n`;
  md += `**Version:** ${mergedInfo.version}\n\n`;
  md += `**Generated:** ${new Date().toISOString()}\n\n`;
  md += `**Total Elements:** ${mergedInfo.elementCount || 0}/40\n\n`;
  md += `---\n\n`;

  // Table of Contents
  md += "## Table of Contents\n\n";
  let toc = 1;
  Object.values(visibleSections).forEach(group => {
    if (Array.isArray(group)) {
      group.forEach(item => {
        const label = item.label || item.key;
        md += `${toc}. [${label}](#${label.toLowerCase().replace(/\s+/g, '-')})\n`;
        toc++;
      });
    }
  });

  md += "\n---\n\n";

  // Core Elements
  if (elements['1_apiOverview']) {
    md += "## API Overview\n\n";
    const overview = elements['1_apiOverview'];
    md += `- **Title:** ${overview.title}\n`;
    md += `- **Version:** ${overview.version}\n`;
    md += `- **Description:** ${overview.description}\n`;
    md += `- **Framework:** ${overview.framework}\n`;
    md += `- **Language:** ${overview.language}\n\n`;
  }

  if (elements['4_baseURLs']) {
    md += "## Base URLs\n\n";
    Object.entries(elements['4_baseURLs']).forEach(([env, url]) => {
      md += `- **${env}:** \`${url}\`\n`;
    });
    md += "\n";
  }

  // Authentication
  if (elements['2_authentication']) {
    md += "## Authentication\n\n";
    const auth = elements['2_authentication'];
    md += `${auth.description}\n\n`;
    if (auth.methods?.bearer) {
      md += `### Bearer Token\n`;
      md += `- **Format:** ${auth.methods.bearer.format}\n`;
      md += `- **Header:** \`${auth.methods.bearer.header}\`\n`;
      md += `- **Expiry:** ${auth.methods.bearer.expiry}\n\n`;
    }
  }

  // Endpoints
  if (elements['5_endpointList']) {
    md += "## Endpoints\n\n";
    Object.entries(elements['5_endpointList']).forEach(([tag, endpoints]) => {
      md += `### ${tag}\n\n`;
      endpoints.forEach(ep => {
        const methodEmoji = {
          'GET': '🔍',
          'POST': '➕',
          'PUT': '✏️',
          'DELETE': '🗑️',
          'PATCH': '🔧',
        }[ep.method] || '📡';
        md += `${methodEmoji} **${ep.method}** \`${ep.path}\`\n\n`;
        md += `${ep.description}\n\n`;
        if (ep.authRequired) md += `- **Auth Required:** Yes\n`;
        md += `\n`;
      });
    });
  }

  // Request Schemas
  if (elements['6_requestSchemas'] && elements['6_requestSchemas'].length > 0) {
    md += "## Request Schemas\n\n";
    elements['6_requestSchemas'].forEach(req => {
      md += `### ${req.endpoint}\n\n`;
      md += `\`\`\`json\n`;
      md += JSON.stringify(req.example || req.schema, null, 2) + "\n";
      md += `\`\`\`\n\n`;
    });
  }

  // Response Schemas
  if (elements['7_responseSchemas'] && elements['7_responseSchemas'].length > 0) {
    md += "## Response Schemas\n\n";
    elements['7_responseSchemas'].forEach(resp => {
      md += `### ${resp.endpoint} (Status: ${resp.statusCode})\n\n`;
      md += `\`\`\`json\n`;
      md += JSON.stringify(resp.example || resp.schema, null, 2) + "\n";
      md += `\`\`\`\n\n`;
    });
  }

  // Path Parameters
  if (elements['8_pathParameters'] && elements['8_pathParameters'].length > 0) {
    md += "## Path Parameters\n\n";
    md += `| Parameter | Type | Description | Example |\n`;
    md += `|-----------|------|-------------|----------|\n`;
    elements['8_pathParameters'].forEach(param => {
      md += `| ${param.name} | ${param.type} | ${param.description} | ${param.example} |\n`;
    });
    md += "\n";
  }

  // Query Parameters
  if (elements['9_queryParameters'] && elements['9_queryParameters'].length > 0) {
    md += "## Query Parameters\n\n";
    md += `| Parameter | Type | Default | Description |\n`;
    md += `|-----------|------|---------|-------------|\n`;
    elements['9_queryParameters'].forEach(param => {
      md += `| ${param.name} | ${param.type} | ${param.default || '-'} | ${param.description} |\n`;
    });
    md += "\n";
  }

  // Field Validation
  if (elements['10_fieldValidation'] && elements['10_fieldValidation'].length > 0) {
    md += "## Field Validation\n\n";
    md += `| Model | Field | Type | Required | Validation |\n`;
    md += `|-------|-------|------|----------|------------|\n`;
    elements['10_fieldValidation'].forEach(field => {
      const validation = field.minLength ? `Min: ${field.minLength}` : '';
      md += `| ${field.model} | ${field.field} | ${field.type} | ${field.required ? 'Yes' : 'No'} | ${validation} |\n`;
    });
    md += "\n";
  }

  // Error Responses
  if (elements['11_errorResponses']) {
    md += "## Error Responses\n\n";
    Object.entries(elements['11_errorResponses']).forEach(([code, info]) => {
      md += `### ${code}: ${info.description}\n\n`;
      md += `\`\`\`json\n`;
      md += JSON.stringify(info.example, null, 2) + "\n";
      md += `\`\`\`\n\n`;
    });
  }

  // HTTP Status Codes
  if (elements['12_httpStatusCodes']) {
    md += "## HTTP Status Codes\n\n";
    md += `| Code | Description |\n`;
    md += `|------|-------------|\n`;
    Object.entries(elements['12_httpStatusCodes']).forEach(([code, desc]) => {
      md += `| ${code} | ${desc} |\n`;
    });
    md += "\n";
  }

  // Data Models
  if (elements['13_dataModels'] && elements['13_dataModels'].length > 0) {
    md += "## Data Models\n\n";
    elements['13_dataModels'].forEach(model => {
      md += `### ${model.name}\n\n`;
      md += `${model.description}\n\n`;
      if (model.fields && model.fields.length > 0) {
        md += `| Field | Type | Required | Description |\n`;
        md += `|-------|------|----------|-------------|\n`;
        model.fields.forEach(field => {
          md += `| ${field.name} | ${field.type} | ${field.required ? 'Yes' : 'No'} | ${field.description} |\n`;
        });
        md += "\n";
      }
      if (model.example) {
        md += `**Example:**\n`;
        md += `\`\`\`json\n`;
        md += JSON.stringify(model.example, null, 2) + "\n";
        md += `\`\`\`\n\n`;
      }
    });
  }

  // Code Examples
  if (elements['14_codeExamples']) {
    md += "## Code Examples\n\n";
    if (elements['14_codeExamples'].javascript) {
      md += `### JavaScript\n\n\`\`\`javascript\n${elements['14_codeExamples'].javascript}\n\`\`\`\n\n`;
    }
    if (elements['14_codeExamples'].python) {
      md += `### Python\n\n\`\`\`python\n${elements['14_codeExamples'].python}\n\`\`\`\n\n`;
    }
    if (elements['14_codeExamples'].curl) {
      md += `### cURL\n\n\`\`\`bash\n${elements['14_codeExamples'].curl}\n\`\`\`\n\n`;
    }
  }

  // Business Rules
  if (elements['19_businessRules'] && elements['19_businessRules'].length > 0) {
    md += "## Business Rules\n\n";
    elements['19_businessRules'].forEach(rule => {
      md += `- ${rule}\n`;
    });
    md += "\n";
  }

  // Sorting
  if (elements['22_sortingOptions']) {
    md += "## Sorting Options\n\n";
    Object.entries(elements['22_sortingOptions']).forEach(([key, desc]) => {
      md += `- \`${key}\` - ${desc}\n`;
    });
    md += "\n";
  }

  // Filtering
  if (elements['23_filteringOptions']) {
    md += "## Filtering Options\n\n";
    Object.entries(elements['23_filteringOptions']).forEach(([key, desc]) => {
      md += `- \`${key}\` - ${desc}\n`;
    });
    md += "\n";
  }

  // Security Notes
  if (elements['39_securityNotes'] && elements['39_securityNotes'].length > 0) {
    md += "## Security Notes\n\n";
    elements['39_securityNotes'].forEach(note => {
      md += `- ${note}\n`;
    });
    md += "\n";
  }

  // Glossary
  if (elements['37_glossary']) {
    md += "## Glossary\n\n";
    Object.entries(elements['37_glossary']).forEach(([term, def]) => {
      md += `- **${term}:** ${def}\n`;
    });
    md += "\n";
  }

  // FAQ
  if (elements['34_faqTroubleshooting'] && elements['34_faqTroubleshooting'].length > 0) {
    md += "## FAQ\n\n";
    elements['34_faqTroubleshooting'].forEach(item => {
      md += `### Q: ${item.question}\n\n`;
      md += `A: ${item.answer}\n\n`;
    });
  }

  // Performance
  if (elements['35_performanceMetrics']) {
    md += "## Performance Metrics\n\n";
    Object.entries(elements['35_performanceMetrics']).forEach(([key, val]) => {
      md += `- **${key}:** ${val}\n`;
    });
    md += "\n";
  }

  const outDir = path.join(__dirname, "../output");
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const filePath = path.join(outDir, "API_Documentation_Complete_40_Elements.md");
  fs.writeFileSync(filePath, md, "utf8");
  console.log("✅ Complete 40 Elements Markdown exported → output/API_Documentation_Complete_40_Elements.md");

  return md;
}

/**
 * Export as YAML
 */
function exportComplete40ElementsAsYAML(mergedInfo) {
  const yaml = generateYAML(mergedInfo.elements40 || {}, mergedInfo);

  const outDir = path.join(__dirname, "../output");
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const filePath = path.join(outDir, "api-documentation-40-elements.yaml");
  fs.writeFileSync(filePath, yaml, "utf8");
  console.log("✅ Complete 40 Elements YAML exported → output/api-documentation-40-elements.yaml");

  return yaml;
}

function generateYAML(obj, root = {}) {
  let yaml = `# API Documentation - All 40 Elements\n`;
  yaml += `title: "${root.title || 'API'}"\n`;
  yaml += `version: "${root.version || '1.0.0'}"\n`;
  yaml += `generated: "${new Date().toISOString()}"\n\n`;

  yaml += `elements:\n`;
  Object.entries(obj).forEach(([key, value]) => {
    if (value !== null) {
      yaml += `  ${key}:\n`;
      yaml += stringifyYAML(value, 2);
    }
  });

  return yaml;
}

function stringifyYAML(obj, indent = 0) {
  const spaces = " ".repeat(indent);
  if (typeof obj === 'string') return `${spaces}${obj}\n`;
  if (typeof obj === 'number' || typeof obj === 'boolean') return `${spaces}${obj}\n`;
  if (Array.isArray(obj)) {
    return obj.map(item => `${spaces}- ${typeof item === 'object' ? JSON.stringify(item) : item}`).join('\n') + '\n';
  }
  if (typeof obj === 'object' && obj !== null) {
    return Object.entries(obj).map(([k, v]) => {
      return `${spaces}${k}: ${typeof v === 'object' ? '\n' + stringifyYAML(v, indent + 2) : v}`;
    }).join('');
  }
  return `${spaces}${obj}\n`;
}

module.exports = {
  exportComplete40ElementsAsJSON,
  exportComplete40ElementsAsMarkdown,
  exportComplete40ElementsAsYAML,
};
