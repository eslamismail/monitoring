declare module 'ml-regression' {
  export class SimpleLinearRegression {
    constructor(x: number[], y: number[])
    predict(x: number): number
    toJSON(): any
    static load(model: any): SimpleLinearRegression
  }
}
