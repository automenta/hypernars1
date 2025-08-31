import {jest} from '@jest/globals';
import {NAR} from '../NAR.js';
import {Budget} from "../support/Budget.js";
import {Hyperedge} from "../support/Hyperedge.js";

/**
 * Generates an array of simple Narsese belief statements.
 * @param {number} count - The number of beliefs to generate.
 * @returns {string[]} An array of Narsese statements.
 */
export function generateBeliefs(count) {
    const beliefs = [];
    for (let i = 0; i < count; i++) {
        beliefs.push(`(<concept_${i} --> property_${i}>).`);
    }
    return beliefs;
}

/**
 * Runs the NAR system for a specified number of cycles and measures execution time.
 * @param {NAR} nar - The NARHyper instance to run.
 * @param {number} cycles - The number of cycles to run.
 * @returns {number} The execution time in milliseconds.
 */
export function runWithTiming(nar, cycles) {
    const startTime = performance.now();
    nar.run(cycles);
    const endTime = performance.now();
    return endTime - startTime;
}

/**
 * Creates a mock NAR object for testing components in isolation.
 * This avoids the overhead of instantiating a full NAR system.
 * @returns {object} A mock NAR object with jest.fn() for key methods.
 */
export const createMockNar = () => ({
    state: {
        hypergraph: new Map(),
        index: {
            addToIndex: jest.fn(),
            removeFromIndex: jest.fn(),
        },
        activations: {
            delete: jest.fn(),
        },
    },
    config: {
        beliefCapacity: 5,
        questionTimeout: 1000,
    },
    expressionEvaluator: {
        parseAndAdd: jest.fn(),
        parseQuestion: jest.fn(),
    },
    memoryManager: {
        allocateResources: jest.fn((_, params) => new Budget(params.importance || 0.5, 0.5, 0.5)),
    },
    contradictionManager: {
        detectContradictions: jest.fn(),
    },
    propagation: {
        propagate: jest.fn(),
    },
    questionHandler: {
        checkQuestionAnswers: jest.fn(),
    },
    emit: jest.fn(),
    _log: jest.fn(),
});


/**
 * Sets up a test environment for a NAR test.
 * This can create either a real NAR instance or a mock NAR instance.
 * It also spies on Hyperedge.revise.
 *
 * @param {object} options - The options for setting up the test NAR.
 * @param {boolean} [options.mock=false] - Whether to create a mock NAR.
 * @param {object} [options.config={}] - The config for the real NAR.
 * @returns {{nar: (NAR|object), reviseSpy: jest.SpyInstance}}
 */
export function setupTestNar({mock = false, config = {}} = {}) {
    let nar;
    if (mock) {
        nar = createMockNar();
    } else {
        nar = new NAR({useAdvanced: true, ...config});
    }

    const reviseSpy = jest.spyOn(Hyperedge.prototype, 'revise');

    return {nar, reviseSpy};
}

/**
 * Cleans up spies and mocks after a test by restoring all mocks.
 * This should be called in an `afterEach` block.
 */
export function cleanupTestNar() {
    jest.restoreAllMocks();
    jest.clearAllMocks();
}


/**
 * Wraps a test function with fake timers.
 * This is useful for tests that involve asynchronous operations and time.
 *
 * @param {function} testFn - The test function to wrap.
 * @returns {function} The wrapped test function.
 */
export function withFakeTimers(testFn) {
    return async () => {
        jest.useFakeTimers();
        try {
            await testFn();
        } finally {
            jest.runOnlyPendingTimers();
            jest.useRealTimers();
        }
    };
}
