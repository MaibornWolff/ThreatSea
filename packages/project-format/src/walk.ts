import type { PathNode } from "./issues.js";

/** `"skip"` leaves the current value's children out, `"stop"` ends the walk. */
export type WalkDecision = "skip" | "stop" | void;

export type WalkVisitor = (value: unknown, path: PathNode | undefined, depth: number) => WalkDecision;

function isContainer(value: unknown): value is object {
    return typeof value === "object" && value !== null;
}

/** An open array or object, and which of its children is being visited. */
class Frame {
    /** The object's own keys, or undefined for an array. */
    private readonly keys: string[] | undefined;
    private position = -1;
    /** Handed to a number, boolean or null child; see ScalarChildPath. */
    readonly scalarChildPath: PathNode = new ScalarChildPath(this);

    constructor(
        private readonly container: object,
        readonly path: PathNode | undefined,
        readonly depth: number
    ) {
        this.keys = Array.isArray(container) ? undefined : Object.keys(container);
    }

    /** Moves to the next child; false once all children were visited. */
    advance(): boolean {
        this.position += 1;
        const childCount = this.keys === undefined ? (this.container as unknown[]).length : this.keys.length;
        return this.position < childCount;
    }

    get child(): unknown {
        return this.keys === undefined
            ? (this.container as unknown[])[this.position]
            : (this.container as Record<string, unknown>)[this.keys[this.position]!];
    }

    get segment(): string {
        return this.keys === undefined ? String(this.position) : this.keys[this.position]!;
    }
}

// One per open container, naming whichever child is being visited, so a huge array of numbers costs no allocation per
// element. It is only valid during that child's visit.
class ScalarChildPath implements PathNode {
    constructor(private readonly frame: Frame) {}

    get parent(): PathNode | undefined {
        return this.frame.path;
    }

    get segment(): string {
        return this.frame.segment;
    }
}

/**
 * Visits `root` and everything below it depth-first, each value before its children, in index or key order. The root
 * has depth 1 and path undefined. The path of a container or string stays valid after its visit; the path of any other
 * value only during it. Iterative and holding one frame per open container, so memory grows with nesting depth only.
 */
export function walkDocument(root: unknown, visit: WalkVisitor): void {
    const rootDecision = visit(root, undefined, 1);
    if (rootDecision !== undefined || !isContainer(root)) {
        return;
    }
    const stack: Frame[] = [new Frame(root, undefined, 1)];
    while (stack.length > 0) {
        const frame = stack[stack.length - 1]!;
        if (!frame.advance()) {
            stack.pop();
            continue;
        }
        const child = frame.child;
        const childIsContainer = isContainer(child);
        const childPath =
            childIsContainer || typeof child === "string"
                ? { parent: frame.path, segment: frame.segment }
                : frame.scalarChildPath;
        const decision = visit(child, childPath, frame.depth + 1);
        if (decision === "stop") {
            return;
        }
        if (decision !== "skip" && childIsContainer) {
            stack.push(new Frame(child, childPath, frame.depth + 1));
        }
    }
}
