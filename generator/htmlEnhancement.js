/**
 * HTML Generator Enhancement
 * Integrates 40 elements into HTML output
 * Works with existing htmlGenerator without touching UI
 */

const fs = require("fs");
const path = require("path");

/**
 * Enhance existing mergedInfo with 40 elements rendering
 */
function enhanceWithComplete40Elements(mergedInfo) {
  if (!mergedInfo.elements40) return mergedInfo;

  const elements = mergedInfo.elements40;
  const visibleSections = mergedInfo.visibleSections || {};
  const structured = mergedInfo.structuredContent || {};
  const features = mergedInfo.features || {};

  // Generate enhanced sections HTML
  const enhancedSections = {
    authentication: generateAuthSection(elements['2_authentication']),
    businessRules: generateBusinessRulesSection(elements['19_businessRules']),
    fieldValidation: generateFieldValidationSection(elements['10_fieldValidation']),
    errorResponses: generateErrorResponsesSection(elements['11_errorResponses']),
    statusCodes: generateStatusCodesSection(elements['12_httpStatusCodes']),
    pathParams: generatePathParamsSection(elements['8_pathParameters']),
    queryParams: generateQueryParamsSection(elements['9_queryParameters']),
    sorting: generateSortingSection(elements['22_sortingOptions']),
    filtering: generateFilteringSection(elements['23_filteringOptions']),
    pagination: generatePaginationSection(elements),
    caching: generateCachingSection(elements['26_cachingPolicy']),
    webhooks: generateWebhooksSection(elements['28_webhooks']),
    admin: generateAdminSection(elements['29_adminEndpoints']),
    security: generateSecuritySection(elements['39_securityNotes']),
    glossary: generateGlossarySection(elements['37_glossary']),
    faq: generateFAQSection(elements['34_faqTroubleshooting']),
    performance: generatePerformanceSection(elements['35_performanceMetrics']),
    deprecations: generateDeprecationsSection(elements['40_deprecations']),
  };

  return {
    ...mergedInfo,
    enhancedSections,
    features,
    elementCount: mergedInfo.elementCount || 0,
  };
}

// ========== SECTION GENERATORS ==========

function generateAuthSection(auth) {
  if (!auth) return '';
  return `
    <div class="section-card">
      <h3>🔐 Authentication</h3>
      <p>${auth.description}</p>
      ${auth.loginEndpoint ? `<p><strong>Login:</strong> <code>${auth.loginEndpoint}</code></p>` : ''}
      ${auth.methods?.bearer ? `<p><strong>Format:</strong> <code>${auth.methods.bearer.header}</code></p>` : ''}
    </div>
  `;
}

function generateBusinessRulesSection(rules) {
  if (!rules || rules.length === 0) return '';
  return `
    <div class="section-card">
      <h3>📋 Business Rules</h3>
      <ul>
        ${rules.map(rule => `<li>${rule}</li>`).join('')}
      </ul>
    </div>
  `;
}

function generateFieldValidationSection(validations) {
  if (!validations || validations.length === 0) return '';
  return `
    <div class="section-card">
      <h3>✅ Field Validation</h3>
      <table class="validation-table">
        <thead>
          <tr><th>Field</th><th>Type</th><th>Required</th><th>Validation</th></tr>
        </thead>
        <tbody>
          ${validations.slice(0, 10).map(v => `
            <tr>
              <td><code>${v.field}</code></td>
              <td><code>${v.type}</code></td>
              <td>${v.required ? '✓' : '✗'}</td>
              <td>${v.minLength ? `Min: ${v.minLength}` : ''} ${v.maxLength ? `Max: ${v.maxLength}` : ''}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function generateErrorResponsesSection(errors) {
  if (!errors) return '';
  return `
    <div class="section-card">
      <h3>❌ Error Responses</h3>
      <div class="error-codes">
        ${Object.entries(errors).map(([code, info]) => `
          <div class="error-item">
            <strong class="error-code">${code}</strong>
            <p class="error-desc">${info.description}</p>
            ${info.example ? `<pre>${JSON.stringify(info.example, null, 2)}</pre>` : ''}
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function generateStatusCodesSection(codes) {
  if (!codes) return '';
  return `
    <div class="section-card">
      <h3>🔢 HTTP Status Codes</h3>
      <table class="status-table">
        <tbody>
          ${Object.entries(codes).map(([code, desc]) => `
            <tr>
              <td><strong>${code}</strong></td>
              <td>${desc}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function generatePathParamsSection(params) {
  if (!params || params.length === 0) return '';
  return `
    <div class="section-card">
      <h3>📍 Path Parameters</h3>
      <table class="params-table">
        <thead>
          <tr><th>Name</th><th>Type</th><th>Description</th><th>Example</th></tr>
        </thead>
        <tbody>
          ${params.slice(0, 10).map(p => `
            <tr>
              <td><code>${p.name}</code></td>
              <td><code>${p.type}</code></td>
              <td>${p.description}</td>
              <td><code>${p.example}</code></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function generateQueryParamsSection(params) {
  if (!params || params.length === 0) return '';
  return `
    <div class="section-card">
      <h3>🔍 Query Parameters</h3>
      <table class="params-table">
        <thead>
          <tr><th>Name</th><th>Type</th><th>Default</th><th>Description</th></tr>
        </thead>
        <tbody>
          ${params.slice(0, 10).map(p => `
            <tr>
              <td><code>${p.name}</code></td>
              <td><code>${p.type}</code></td>
              <td>${p.default || '-'}</td>
              <td>${p.description}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function generateSortingSection(sorting) {
  if (!sorting) return '';
  return `
    <div class="section-card">
      <h3>↕️ Sorting Options</h3>
      <ul>
        ${Object.entries(sorting).map(([key, desc]) => `
          <li><code>${key}</code> - ${desc}</li>
        `).join('')}
      </ul>
    </div>
  `;
}

function generateFilteringSection(filtering) {
  if (!filtering) return '';
  return `
    <div class="section-card">
      <h3>🔎 Filtering Options</h3>
      <ul>
        ${Object.entries(filtering).map(([key, desc]) => `
          <li><code>${key}</code> - ${desc}</li>
        `).join('')}
      </ul>
    </div>
  `;
}

function generatePaginationSection(elements) {
  const queryParams = elements['9_queryParameters'];
  if (!queryParams || queryParams.length === 0) return '';
  return `
    <div class="section-card">
      <h3>📄 Pagination</h3>
      <p>Supported pagination parameters:</p>
      <ul>
        ${queryParams.filter(p => ['limit', 'offset', 'page'].includes(p.name)).map(p => `
          <li><code>${p.name}</code> (default: ${p.default || 'N/A'})</li>
        `).join('')}
      </ul>
    </div>
  `;
}

function generateCachingSection(caching) {
  if (!caching) return '';
  return `
    <div class="section-card">
      <h3>💾 Caching Policy</h3>
      <table class="cache-table">
        <thead>
          <tr><th>Method</th><th>Policy</th></tr>
        </thead>
        <tbody>
          ${Object.entries(caching).map(([method, policy]) => `
            <tr>
              <td><strong>${method}</strong></td>
              <td><code>${policy}</code></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function generateWebhooksSection(webhooks) {
  if (!webhooks) return '';
  return `
    <div class="section-card">
      <h3>🔔 Webhooks</h3>
      <p><strong>Status:</strong> ${webhooks.enabled ? '✓ Enabled' : '✗ Not Implemented'}</p>
      ${webhooks.events ? `
        <p><strong>Events:</strong></p>
        <ul>
          ${webhooks.events.map(e => `<li><code>${e}</code></li>`).join('')}
        </ul>
      ` : ''}
    </div>
  `;
}

function generateAdminSection(admin) {
  if (!admin || admin.length === 0) return '';
  return `
    <div class="section-card">
      <h3>👑 Admin Endpoints</h3>
      <table class="admin-table">
        <thead>
          <tr><th>Endpoint</th><th>Description</th></tr>
        </thead>
        <tbody>
          ${admin.map(a => `
            <tr>
              <td><code>${a.method} ${a.path}</code></td>
              <td>${a.description}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function generateSecuritySection(security) {
  if (!security || security.length === 0) return '';
  return `
    <div class="section-card">
      <h3>🔒 Security Notes</h3>
      <ul>
        ${security.map(note => `<li>${note}</li>`).join('')}
      </ul>
    </div>
  `;
}

function generateGlossarySection(glossary) {
  if (!glossary || Object.keys(glossary).length === 0) return '';
  return `
    <div class="section-card">
      <h3>📚 Glossary</h3>
      <dl>
        ${Object.entries(glossary).map(([term, def]) => `
          <dt><strong>${term}</strong></dt>
          <dd>${def}</dd>
        `).join('')}
      </dl>
    </div>
  `;
}

function generateFAQSection(faq) {
  if (!faq || faq.length === 0) return '';
  return `
    <div class="section-card">
      <h3>❓ FAQ</h3>
      <div class="faq-list">
        ${faq.map((item, idx) => `
          <div class="faq-item">
            <strong class="faq-q">Q: ${item.question}</strong>
            <p class="faq-a">A: ${item.answer}</p>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function generatePerformanceSection(perf) {
  if (!perf) return '';
  return `
    <div class="section-card">
      <h3>⚡ Performance Metrics</h3>
      <ul>
        ${Object.entries(perf).map(([key, val]) => `
          <li><strong>${key}:</strong> ${val}</li>
        `).join('')}
      </ul>
    </div>
  `;
}

function generateDeprecationsSection(deprecations) {
  if (!deprecations || deprecations.length === 0) return '';
  return `
    <div class="section-card">
      <h3>⚠️ Deprecations</h3>
      <table class="deprecation-table">
        <thead>
          <tr><th>Endpoint</th><th>Sunset Date</th><th>Replacement</th></tr>
        </thead>
        <tbody>
          ${deprecations.map(d => `
            <tr>
              <td><code>${d.endpoint}</code></td>
              <td>${d.sunsetDate}</td>
              <td>${d.replacement}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

module.exports = { enhanceWithComplete40Elements };
