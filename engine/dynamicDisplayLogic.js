/**
 * Dynamic Display Logic
 * Intelligently shows/hides sections based on what's actually in the API
 */

class DynamicDisplayLogic {
  constructor(analysis) {
    this.analysis = analysis;
    this.codebase = analysis.rawCode || '';
    this.routes = analysis.routes || [];
    this.features = this.detectAllFeatures();
  }

  /**
   * Detect all features present in the API
   */
  detectAllFeatures() {
    return {
      hasAuthentication: this.hasAuth(),
      hasPagination: this.hasPagination(),
      hasSorting: this.hasSorting(),
      hasFiltering: this.hasFiltering(),
      hasRateLimiting: this.hasRateLimiting(),
      hasCaching: this.hasCaching(),
      hasWebhooks: this.hasWebhooks(),
      hasAdminEndpoints: this.hasAdminEndpoints(),
      hasDeprecations: this.hasDeprecations(),
      hasConcurrency: this.hasConcurrency(),
      hasVersioning: this.hasVersioning(),
      hasChangelog: this.hasChangelog(),
    };
  }

  /**
   * Get visible sections - ONLY sections that should be shown
   * NEVER shows empty sections or "Not Implemented"
   */
  getVisibleSections() {
    const visible = {};

    // ========== ALWAYS SHOW (Core) ==========
    visible.coreGroup = [
      { key: '1_apiOverview', label: 'API Overview' },
      { key: '4_baseURLs', label: 'Base URLs' },
      { key: '5_endpointList', label: 'Endpoints' },
      { key: '6_requestSchemas', label: 'Request Schemas' },
      { key: '7_responseSchemas', label: 'Response Schemas' },
      { key: '11_errorResponses', label: 'Error Responses' },
      { key: '12_httpStatusCodes', label: 'Status Codes' },
      { key: '13_dataModels', label: 'Data Models' },
      { key: '14_codeExamples', label: 'Code Examples' },
      { key: '37_glossary', label: 'Glossary' },
      { key: '38_environments', label: 'Environments' },
      { key: '39_securityNotes', label: 'Security Notes' },
    ];

    // ========== CONDITIONAL: Authentication ==========
    if (this.features.hasAuthentication) {
      visible.authGroup = [
        { key: '2_authentication', label: 'Authentication' },
        { key: '3_globalHeaders', label: 'Global Headers' },
      ];
    }

    // ========== CONDITIONAL: Organization ==========
    if (this.routes.length > 0) {
      visible.organizationGroup = [
        { key: '15_tagOrganization', label: 'Tag Organization' },
        { key: '16_modelRelationships', label: 'Model Relationships' },
        { key: '17_endpointDependencies', label: 'Dependencies' },
        { key: '18_stateTransitions', label: 'State Transitions' },
        { key: '19_businessRules', label: 'Business Rules' },
        { key: '20_conditionalRequirements', label: 'Conditions' },
        { key: '21_defaultValues', label: 'Defaults' },
        { key: '24_resourceCounts', label: 'Counts' },
      ];
    }

    // ========== CONDITIONAL: Parameters ==========
    const paramGroup = [];
    if (this.features.hasPagination) {
      paramGroup.push({ key: '9_queryParameters', label: 'Pagination' });
    }
    if (this.features.hasSorting) {
      paramGroup.push({ key: '22_sortingOptions', label: 'Sorting' });
    }
    if (this.features.hasFiltering) {
      paramGroup.push({ key: '23_filteringOptions', label: 'Filtering' });
    }
    if (paramGroup.length > 0) {
      paramGroup.unshift({ key: '8_pathParameters', label: 'Path Parameters' });
      visible.paramGroup = paramGroup;
    }

    // ========== CONDITIONAL: Validation ==========
    if (this.hasValidation()) {
      visible.validationGroup = [
        { key: '10_fieldValidation', label: 'Field Validation' },
      ];
    }

    // ========== CONDITIONAL: Advanced ==========
    const advancedGroup = [];
    if (this.features.hasRateLimiting) {
      advancedGroup.push({ key: 'rateLimiting', label: 'Rate Limiting' });
    }
    if (this.features.hasCaching) {
      advancedGroup.push({ key: '26_cachingPolicy', label: 'Caching' });
    }
    if (this.features.hasConcurrency) {
      advancedGroup.push({ key: '27_concurrencyControl', label: 'Concurrency' });
    }
    if (this.features.hasWebhooks) {
      advancedGroup.push({ key: '28_webhooks', label: 'Webhooks' });
    }
    if (this.features.hasVersioning) {
      advancedGroup.push({ key: '25_idempotency', label: 'Idempotency' });
    }
    if (advancedGroup.length > 0) {
      visible.advancedGroup = advancedGroup;
    }

    // ========== CONDITIONAL: Extended ==========
    const extendedGroup = [];
    if (this.features.hasAdminEndpoints) {
      extendedGroup.push({ key: '29_adminEndpoints', label: 'Admin Endpoints' });
    }
    if (this.features.hasDeprecations) {
      extendedGroup.push({ key: '40_deprecations', label: 'Deprecations' });
    }
    extendedGroup.push(
      { key: '30_testCredentials', label: 'Test Credentials' },
      { key: '31_postmanCollection', label: 'Postman Collection' },
      { key: '32_openAPISpec', label: 'OpenAPI Spec' }
    );
    if (extendedGroup.length > 0) {
      visible.extendedGroup = extendedGroup;
    }

    // ========== CONDITIONAL: Meta ==========
    const metaGroup = [];
    metaGroup.push({ key: '34_faqTroubleshooting', label: 'FAQ' });
    metaGroup.push({ key: '35_performanceMetrics', label: 'Performance' });
    if (this.features.hasChangelog) {
      metaGroup.push({ key: '36_changelog', label: 'Changelog' });
    }
    metaGroup.push({ key: '33_sdkInfo', label: 'SDKs' });
    if (metaGroup.length > 0) {
      visible.metaGroup = metaGroup;
    }

    return visible;
  }

  /**
   * Get a cleaner structure for rendering
   */
  getStructuredContent(allElements) {
    const visible = this.getVisibleSections();
    const structured = {};

    Object.entries(visible).forEach(([groupName, items]) => {
      structured[groupName] = items
        .map(item => {
          const element = allElements[item.key];
          if (element !== null && element !== undefined) {
            return {
              key: item.key,
              label: item.label,
              content: element,
            };
          }
          return null;
        })
        .filter(item => item !== null);
    });

    // Remove empty groups
    Object.keys(structured).forEach(key => {
      if (structured[key].length === 0) {
        delete structured[key];
      }
    });

    return structured;
  }

  /**
   * Check if section should be displayed
   */
  isSectionVisible(sectionKey) {
    const visible = this.getVisibleSections();
    
    for (const groupItems of Object.values(visible)) {
      if (groupItems.some(item => item.key === sectionKey)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Get all visible section keys
   */
  getVisibleKeys() {
    const visible = this.getVisibleSections();
    const keys = [];
    
    Object.values(visible).forEach(groupItems => {
      groupItems.forEach(item => keys.push(item.key));
    });
    
    return keys;
  }

  /**
   * Get feature summary
   */
  getFeatureSummary() {
    const enabled = Object.entries(this.features)
      .filter(([_, value]) => value === true)
      .map(([key]) => key);

    return {
      total: enabled.length,
      features: enabled,
      summary: `${enabled.length} advanced features detected`,
    };
  }

  // ========== DETECTION METHODS ==========

  hasAuth() {
    const patterns = ['jwt', 'bearer', 'oauth', 'auth', 'token', 'login'];
    return patterns.some(p => this.codebase.toLowerCase().includes(p));
  }

  hasPagination() {
    return /limit|offset|page|per_page|pagesize|pagination/i.test(this.codebase);
  }

  hasSorting() {
    return /sort|order\s*by|orderby|\?sort=/i.test(this.codebase);
  }

  hasFiltering() {
    return /filter|where|search|query|\/filter/i.test(this.codebase);
  }

  hasRateLimiting() {
    return /rate.?limit|ratelimit|throttle|x-ratelimit|429|too many|requests per/i.test(this.codebase);
  }

  hasCaching() {
    return /cache|etag|last-modified|cache-control|304|if-none-match/i.test(this.codebase);
  }

  hasWebhooks() {
    return /webhook|callback|event|subscribe|push|trigger/i.test(this.codebase);
  }

  hasAdminEndpoints() {
    return /admin|isadmin|role.*admin|permission|authorize|@admin|isAdmin/i.test(this.codebase);
  }

  hasDeprecations() {
    return /@deprecated|deprecated|sunset|will be removed|no longer supported/i.test(this.codebase);
  }

  hasConcurrency() {
    return /version|etag|optimistic|conflict|409|concurrency|lock|update.*version/i.test(this.codebase);
  }

  hasVersioning() {
    return /version|v1|v2|api\/v|@version|\/v\d/i.test(this.codebase);
  }

  hasChangelog() {
    return /changelog|release notes|version history|v\d\.\d\.\d/i.test(this.codebase);
  }

  hasValidation() {
    return this.analysis.models && this.analysis.models.some(m => 
      m.fields && m.fields.some(f => f.minLength || f.maxLength || f.pattern)
    );
  }
}

module.exports = DynamicDisplayLogic;
