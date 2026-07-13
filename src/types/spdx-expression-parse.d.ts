declare module 'spdx-expression-parse' {
  export interface SpdxExpressionNode {
    license?: string;
    exception?: string;
    plus?: boolean;
    conjunction?: 'and' | 'or';
    left?: SpdxExpressionNode;
    right?: SpdxExpressionNode;
  }

  export default function parse(expression: string): SpdxExpressionNode;
}
