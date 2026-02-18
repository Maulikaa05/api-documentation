const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const fs = require('fs');
const path = require('path');

/**
 * ULTIMATE SCHEMA ANALYZER
 * Extracts REAL schemas from TypeScript, Python, Java, Go, etc.
 * NO hardcoding, NO fake data - everything from actual source code
 */

class SchemaAnalyzer {
  constructor() {
    this.cache = new Map();
  }

  /**
   * Main entry point - analyze a directory for schemas
   */
  analyzeDirectory(dirPath, targetFile = null) {
    const schemas = {};
    
    if (!fs.existsSync(dirPath)) {
      return schemas;
    }

    const files = fs.readdirSync(dirPath);
    
    for (const file of files) {
      const filePath = path.join(dirPath, file);
      const stat = fs.statSync(filePath);
      
      if (stat.isDirectory()) continue;
      
      // Extract based on file type
      if (file.endsWith('.ts') || file.endsWith('.tsx')) {
        Object.assign(schemas, this.extractTypeScriptSchemas(filePath));
      } else if (file.endsWith('.py')) {
        Object.assign(schemas, this.extractPythonSchemas(filePath));
      } else if (file.endsWith('.java')) {
        Object.assign(schemas, this.extractJavaSchemas(filePath));
      } else if (file.endsWith('.go')) {
        Object.assign(schemas, this.extractGoSchemas(filePath));
      }
    }
    
    return schemas;
  }

  /**
   * Extract TypeScript/JavaScript interfaces and types
   */
  extractTypeScriptSchemas(filePath) {
    if (this.cache.has(filePath)) {
      return this.cache.get(filePath);
    }

    const schemas = {};
    
    try {
      const code = fs.readFileSync(filePath, 'utf-8');
      
      const ast = parser.parse(code, {
        sourceType: 'module',
        plugins: ['typescript', 'decorators-legacy', 'jsx']
      });

      traverse(ast, {
        // Extract interfaces
        TSInterfaceDeclaration: (path) => {
          const name = path.node.id.name;
          const properties = {};
          
          path.node.body.body.forEach(member => {
            if (member.type === 'TSPropertySignature' && member.key) {
              const propName = member.key.name || member.key.value;
              const propType = this.getTSType(member.typeAnnotation);
              const optional = member.optional || false;
              
              properties[propName] = {
                type: propType,
                required: !optional,
                nullable: false
              };
            }
          });
          
          schemas[name] = {
            type: 'object',
            properties: properties,
            source: filePath,
            language: 'TypeScript'
          };
        },

        // Extract type aliases
        TSTypeAliasDeclaration: (path) => {
          const name = path.node.id.name;
          const typeAnnotation = path.node.typeAnnotation;
          
          if (typeAnnotation.type === 'TSTypeLiteral') {
            const properties = {};
            
            typeAnnotation.members.forEach(member => {
              if (member.type === 'TSPropertySignature' && member.key) {
                const propName = member.key.name || member.key.value;
                const propType = this.getTSType(member.typeAnnotation);
                
                properties[propName] = {
                  type: propType,
                  required: !member.optional,
                  nullable: false
                };
              }
            });
            
            schemas[name] = {
              type: 'object',
              properties: properties,
              source: filePath,
              language: 'TypeScript'
            };
          }
        },

        // Extract classes (for DTOs)
        ClassDeclaration: (path) => {
          const name = path.node.id?.name;
          if (!name) return;
          
          const properties = {};
          
          path.node.body.body.forEach(member => {
            if (member.type === 'ClassProperty' && member.key) {
              const propName = member.key.name;
              const propType = member.typeAnnotation ? 
                this.getTSType(member.typeAnnotation) : 'any';
              
              properties[propName] = {
                type: propType,
                required: true,
                nullable: false
              };
            }
          });
          
          if (Object.keys(properties).length > 0) {
            schemas[name] = {
              type: 'object',
              properties: properties,
              source: filePath,
              language: 'TypeScript'
            };
          }
        }
      });

      this.cache.set(filePath, schemas);
      return schemas;
      
    } catch (err) {
      console.log(`⚠️  Could not parse TypeScript file: ${filePath}`);
      return {};
    }
  }

  /**
   * Get TypeScript type as string
   */
  getTSType(typeAnnotation) {
    if (!typeAnnotation || !typeAnnotation.typeAnnotation) {
      return 'any';
    }

    const type = typeAnnotation.typeAnnotation;

    switch (type.type) {
      case 'TSStringKeyword':
        return 'string';
      case 'TSNumberKeyword':
        return 'number';
      case 'TSBooleanKeyword':
        return 'boolean';
      case 'TSArrayType':
        return `array<${this.getTSType({ typeAnnotation: type.elementType })}>`;
      case 'TSTypeReference':
        return type.typeName.name || 'object';
      case 'TSUnionType':
        return type.types.map(t => this.getTSType({ typeAnnotation: t })).join(' | ');
      case 'TSLiteralType':
        return 'literal';
      case 'TSAnyKeyword':
        return 'any';
      case 'TSObjectKeyword':
        return 'object';
      default:
        return 'unknown';
    }
  }

  /**
   * Extract Python Pydantic models and dataclasses
   */
  extractPythonSchemas(filePath) {
    const schemas = {};
    
    try {
      const code = fs.readFileSync(filePath, 'utf-8');
      const lines = code.split('\n');
      
      let currentClass = null;
      let currentSchema = null;
      
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        
        // Detect class definition
        const classMatch = line.match(/^class\s+(\w+)\s*\((.*?)\):/);
        if (classMatch) {
          const className = classMatch[1];
          const baseClass = classMatch[2];
          
          // Only process BaseModel (Pydantic) or dataclass
          if (baseClass.includes('BaseModel') || code.includes('@dataclass')) {
            currentClass = className;
            currentSchema = {
              type: 'object',
              properties: {},
              source: filePath,
              language: 'Python'
            };
            schemas[className] = currentSchema;
          }
        }
        
        // Extract field definitions
        if (currentClass && currentSchema) {
          // Match: field_name: Type = ...
          const fieldMatch = line.match(/^\s*(\w+)\s*:\s*([^\s=]+)/);
          if (fieldMatch) {
            const fieldName = fieldMatch[1];
            const fieldType = fieldMatch[2];
            
            currentSchema.properties[fieldName] = {
              type: this.mapPythonType(fieldType),
              required: !line.includes('Optional') && !line.includes('= None'),
              nullable: line.includes('Optional') || line.includes('= None')
            };
          }
        }
        
        // End of class
        if (currentClass && line && !line.startsWith(' ') && !line.startsWith('\t') && line !== '') {
          currentClass = null;
          currentSchema = null;
        }
      }
      
      return schemas;
      
    } catch (err) {
      console.log(`⚠️  Could not parse Python file: ${filePath}`);
      return {};
    }
  }

  /**
   * Map Python types to standard types
   */
  mapPythonType(pythonType) {
    const type = pythonType.toLowerCase();
    
    if (type.includes('str')) return 'string';
    if (type.includes('int')) return 'integer';
    if (type.includes('float') || type.includes('decimal')) return 'number';
    if (type.includes('bool')) return 'boolean';
    if (type.includes('list') || type.includes('[]')) return 'array';
    if (type.includes('dict')) return 'object';
    if (type.includes('date')) return 'date';
    
    return pythonType; // Return as-is if complex type
  }

  /**
   * Extract Java DTOs and entities
   */
  extractJavaSchemas(filePath) {
    const schemas = {};
    
    try {
      const code = fs.readFileSync(filePath, 'utf-8');
      const lines = code.split('\n');
      
      let currentClass = null;
      let currentSchema = null;
      let inClass = false;
      
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        
        // Detect class
        const classMatch = line.match(/(?:public\s+)?class\s+(\w+)/);
        if (classMatch) {
          currentClass = classMatch[1];
          currentSchema = {
            type: 'object',
            properties: {},
            source: filePath,
            language: 'Java'
          };
          schemas[currentClass] = currentSchema;
          inClass = true;
        }
        
        // Extract fields
        if (inClass && currentSchema) {
          // Match: private Type fieldName;
          const fieldMatch = line.match(/(?:private|public|protected)\s+(\w+(?:<.*?>)?)\s+(\w+);/);
          if (fieldMatch) {
            const fieldType = fieldMatch[1];
            const fieldName = fieldMatch[2];
            
            currentSchema.properties[fieldName] = {
              type: this.mapJavaType(fieldType),
              required: true,
              nullable: false
            };
          }
        }
        
        // End class
        if (line === '}' && inClass) {
          inClass = false;
          currentClass = null;
          currentSchema = null;
        }
      }
      
      return schemas;
      
    } catch (err) {
      console.log(`⚠️  Could not parse Java file: ${filePath}`);
      return {};
    }
  }

  /**
   * Map Java types
   */
  mapJavaType(javaType) {
    if (javaType.includes('String')) return 'string';
    if (javaType.includes('Integer') || javaType.includes('int') || javaType.includes('Long')) return 'integer';
    if (javaType.includes('Double') || javaType.includes('Float')) return 'number';
    if (javaType.includes('Boolean') || javaType.includes('boolean')) return 'boolean';
    if (javaType.includes('List') || javaType.includes('[]')) return 'array';
    if (javaType.includes('Map')) return 'object';
    if (javaType.includes('Date')) return 'date';
    
    return javaType;
  }

  /**
   * Extract Go structs
   */
  extractGoSchemas(filePath) {
    const schemas = {};
    
    try {
      const code = fs.readFileSync(filePath, 'utf-8');
      const lines = code.split('\n');
      
      let currentStruct = null;
      let currentSchema = null;
      let inStruct = false;
      
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        
        // Detect struct
        const structMatch = line.match(/type\s+(\w+)\s+struct\s*{/);
        if (structMatch) {
          currentStruct = structMatch[1];
          currentSchema = {
            type: 'object',
            properties: {},
            source: filePath,
            language: 'Go'
          };
          schemas[currentStruct] = currentSchema;
          inStruct = true;
          continue;
        }
        
        // Extract fields
        if (inStruct && currentSchema) {
          // Match: FieldName Type `json:"field_name"`
          const fieldMatch = line.match(/(\w+)\s+(\*?[\w\[\]]+)(?:\s+`json:"(\w+)"`)?/);
          if (fieldMatch) {
            const fieldName = fieldMatch[3] || fieldMatch[1].toLowerCase();
            const fieldType = fieldMatch[2];
            
            currentSchema.properties[fieldName] = {
              type: this.mapGoType(fieldType),
              required: !fieldType.startsWith('*'),
              nullable: fieldType.startsWith('*')
            };
          }
        }
        
        // End struct
        if (line === '}' && inStruct) {
          inStruct = false;
          currentStruct = null;
          currentSchema = null;
        }
      }
      
      return schemas;
      
    } catch (err) {
      console.log(`⚠️  Could not parse Go file: ${filePath}`);
      return {};
    }
  }

  /**
   * Map Go types
   */
  mapGoType(goType) {
    const type = goType.replace('*', '').replace('[]', '');
    
    if (type === 'string') return 'string';
    if (type === 'int' || type === 'int64' || type === 'uint') return 'integer';
    if (type === 'float64' || type === 'float32') return 'number';
    if (type === 'bool') return 'boolean';
    if (goType.startsWith('[]')) return 'array';
    if (type === 'map') return 'object';
    
    return type;
  }

  /**
   * Find best matching schema for a given context
   */
  findMatchingSchema(schemas, context) {
    // Try exact match first
    if (schemas[context]) {
      return schemas[context];
    }
    
    // Try partial matches
    for (const [name, schema] of Object.entries(schemas)) {
      if (name.toLowerCase().includes(context.toLowerCase()) ||
          context.toLowerCase().includes(name.toLowerCase())) {
        return schema;
      }
    }
    
    // Return first non-empty schema
    for (const schema of Object.values(schemas)) {
      if (schema.properties && Object.keys(schema.properties).length > 0) {
        return schema;
      }
    }
    
    return null;
  }

  /**
   * Convert schema to example JSON
   */
  schemaToExample(schema) {
    if (!schema || !schema.properties) {
      return {};
    }

    const example = {};
    
    for (const [key, prop] of Object.entries(schema.properties)) {
      example[key] = this.getExampleValue(prop.type, key);
    }
    
    return example;
  }

  /**
   * Get example value for a type
   */
  getExampleValue(type, fieldName = '') {
    if (typeof type !== 'string') return 'example';
    
    const lowerType = type.toLowerCase();
    const lowerField = fieldName.toLowerCase();
    
    if (lowerType.includes('string')) {
      if (lowerField.includes('email')) return 'user@example.com';
      if (lowerField.includes('name')) return 'John Doe';
      if (lowerField.includes('title')) return 'Example Title';
      if (lowerField.includes('description')) return 'Example description';
      if (lowerField.includes('url') || lowerField.includes('link')) return 'https://example.com';
      if (lowerField.includes('id')) return 'abc123';
      return 'string';
    }
    
    if (lowerType.includes('number') || lowerType.includes('integer') || lowerType.includes('int')) {
      if (lowerField.includes('count')) return 42;
      if (lowerField.includes('id')) return 123;
      return 0;
    }
    
    if (lowerType.includes('boolean') || lowerType.includes('bool')) {
      return true;
    }
    
    if (lowerType.includes('array')) {
      return [];
    }
    
    if (lowerType.includes('date')) {
      return '2024-01-01T00:00:00Z';
    }
    
    if (lowerType.includes('object')) {
      return {};
    }
    
    return null;
  }
}

module.exports = SchemaAnalyzer;
