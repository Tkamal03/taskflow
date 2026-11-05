// jest.setup.ts

// Adds extra matchers like .toBeInTheDocument(), .toHaveText(), etc.
// Without this, those matchers would throw "not a function" errors
import "@testing-library/jest-dom";
