/**
 * TypeScript types for Geometry Input Parameter Schema
 * Based on the specification in agent-instructions/250903_print_queue_agent_instructions.md
 */

export type InputType = 'Float' | 'Integer' | 'Text' | 'Boolean';

export interface CheckboxCondition {
  field: string;
  checked: boolean;
}

export function matchesCheckbox(rule: CheckboxCondition | undefined, values: Record<string, unknown>) {
  return !rule || (values[rule.field] === true) === rule.checked;
}

export interface InputFieldUI {
  collapsedGroup?: string;
  visibleWhen?: CheckboxCondition;
  enabledWhen?: CheckboxCondition;
  alternateLabel?: { when: CheckboxCondition; text: string };
  uiOnly?: boolean;
  restoreCheckedFrom?: string;
}

export interface BaseInputParameter {
  /**
   * Name of the geometry parameter. Only letters (a-z, A-Z), numbers (0-9), and underscores (_) allowed.
   * Pattern: ^[a-zA-Z0-9_]+$
   * Max length: 50 characters
   */
  InputName: string;
  
  /**
   * Description of what this input parameter represents
   * Max length: 250 characters
   */
  InputDescription: string;
  
  /**
   * Data type for this parameter
   */
  InputType: InputType;
  ui?: InputFieldUI;
}

export interface TextInputParameter extends BaseInputParameter {
  InputType: 'Text';
  
  /**
   * Minimum length for Text type parameters
   * Range: 0-250
   */
  TextMinLen: number;
  
  /**
   * Maximum length for Text type parameters
   * Range: 1-250, must be >= TextMinLen
   */
  TextMaxLen: number;
}

export interface NumericInputParameter extends BaseInputParameter {
  InputType: 'Float' | 'Integer';
  NumberDefault?: number;
  
  /**
   * Minimum value for Integer or Float type parameters
   * Optional but at least one of NumberMin or NumberMax should be provided
   */
  NumberMin?: number;
  
  /**
   * Maximum value for Integer or Float type parameters
   * Optional but at least one of NumberMin or NumberMax should be provided
   * If both are provided, must be >= NumberMin
   */
  NumberMax?: number;
}

export interface BooleanInputParameter extends BaseInputParameter {
  InputType: 'Boolean';
}

export type InputParameter = TextInputParameter | NumericInputParameter | BooleanInputParameter;

/**
 * Array of geometry input parameters for a named geometry design
 * Can have 0-50 parameters
 */
export type inputParameterSchema = InputParameter[];

/**
 * Validation helper functions
 */
export const InputParameterValidation = {
  /**
   * Validates that InputName follows the required pattern
   */
  isValidInputName: (name: string): boolean => {
    return /^[a-zA-Z0-9_]+$/.test(name) && name.length >= 1 && name.length <= 50;
  },
  
  /**
   * Validates that description meets length requirements
   */
  isValidDescription: (description: string): boolean => {
    return description.length >= 1 && description.length <= 250;
  },
  
  /**
   * Validates a text parameter configuration
   */
  isValidTextParameter: (param: TextInputParameter): boolean => {
    return param.TextMinLen >= 0 && 
           param.TextMaxLen >= 1 && 
           param.TextMaxLen <= 250 && 
           param.TextMaxLen >= param.TextMinLen;
  },
  
  /**
   * Validates a numeric parameter configuration
   */
  isValidNumericParameter: (param: NumericInputParameter): boolean => {
    // At least one of min or max should be defined
    const hasMinOrMax = param.NumberMin !== undefined || param.NumberMax !== undefined;
    
    // If both are defined, max should be >= min
    const validRange = param.NumberMin === undefined || 
                      param.NumberMax === undefined || 
                      param.NumberMax >= param.NumberMin;
    
    return hasMinOrMax && validRange;
  }
};
