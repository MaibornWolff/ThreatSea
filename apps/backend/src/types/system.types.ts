import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsString, Matches, MaxLength, ValidateIf, ValidateNested } from "class-validator";
import {
    ARRAY_TOO_LONG_MESSAGE,
    FIELD_MUST_BE_ARRAY_MESSAGE,
    FIELD_MUST_BE_STRING_MESSAGE,
    FIELD_MUST_BE_VALID_IMAGE_DATA,
    FIELD_MUST_BE_VALID_PREVIEW_IMAGE,
    MAX_SYMBOL_LENGTH,
    STRING_TOO_LONG_MESSAGE,
    SYSTEM_COMPONENT_SYMBOL_PATTERN,
    SYSTEM_IMAGE_PATTERN,
} from "#middlewares/input-validations/validator-messages.js";
import { SYSTEM_MAX_ELEMENTS } from "#config/config.js";

export interface UpdateSystemRequest {
    data: SystemData | null;
    image?: string | null;
}

/**
 * Validates only each placed component's `symbol`; the system route skips whitelisting, so every
 * other system property stays untouched. Without it the save path stores arbitrary symbols unchecked.
 */
export class ComponentDto {
    // png/jpeg data URL or legacy asset path only; null/empty skipped. See the pattern.
    @ValidateIf((_, value) => value != null && value !== "")
    @IsString({ message: FIELD_MUST_BE_STRING_MESSAGE("symbol") })
    @MaxLength(MAX_SYMBOL_LENGTH, { message: STRING_TOO_LONG_MESSAGE("symbol", MAX_SYMBOL_LENGTH) })
    @Matches(SYSTEM_COMPONENT_SYMBOL_PATTERN, { message: FIELD_MUST_BE_VALID_IMAGE_DATA("symbol") })
    symbol?: string;
}

export class SystemDataDto {
    @ValidateIf((_, value) => value != null)
    @IsArray({ message: FIELD_MUST_BE_ARRAY_MESSAGE("components") })
    @ArrayMaxSize(SYSTEM_MAX_ELEMENTS, { message: ARRAY_TOO_LONG_MESSAGE("components", SYSTEM_MAX_ELEMENTS) })
    @ValidateNested({ each: true })
    @Type(() => ComponentDto)
    components?: ComponentDto[];

    @ValidateIf((_, value) => value != null)
    @IsArray({ message: FIELD_MUST_BE_ARRAY_MESSAGE("pointsOfAttack") })
    @ArrayMaxSize(SYSTEM_MAX_ELEMENTS, { message: ARRAY_TOO_LONG_MESSAGE("pointsOfAttack", SYSTEM_MAX_ELEMENTS) })
    @Type(() => Object)
    pointsOfAttack?: unknown[];

    @ValidateIf((_, value) => value != null)
    @IsArray({ message: FIELD_MUST_BE_ARRAY_MESSAGE("connections") })
    @ArrayMaxSize(SYSTEM_MAX_ELEMENTS, { message: ARRAY_TOO_LONG_MESSAGE("connections", SYSTEM_MAX_ELEMENTS) })
    @Type(() => Object)
    connections?: unknown[];

    @ValidateIf((_, value) => value != null)
    @IsArray({ message: FIELD_MUST_BE_ARRAY_MESSAGE("connectionPoints") })
    @ArrayMaxSize(SYSTEM_MAX_ELEMENTS, { message: ARRAY_TOO_LONG_MESSAGE("connectionPoints", SYSTEM_MAX_ELEMENTS) })
    @Type(() => Object)
    connectionPoints?: unknown[];

    @ValidateIf((_, value) => value != null)
    @IsArray({ message: FIELD_MUST_BE_ARRAY_MESSAGE("annotations") })
    @ArrayMaxSize(SYSTEM_MAX_ELEMENTS, { message: ARRAY_TOO_LONG_MESSAGE("annotations", SYSTEM_MAX_ELEMENTS) })
    @Type(() => Object)
    annotations?: unknown[];
}

export class UpdateSystemRequestDto {
    @ValidateIf((_, value) => value != null)
    @ValidateNested()
    @Type(() => SystemDataDto)
    data?: SystemDataDto | null;

    // A generated snapshot that can exceed MAX_SYMBOL_LENGTH, so only the format is checked; the 10mb body
    // limit bounds the size.
    @ValidateIf((_, value) => value != null && value !== "")
    @IsString({ message: FIELD_MUST_BE_STRING_MESSAGE("image") })
    @Matches(SYSTEM_IMAGE_PATTERN, { message: FIELD_MUST_BE_VALID_PREVIEW_IMAGE("image") })
    image?: string | null;
}

export interface SystemResponse {
    id: number;
    projectId: number;
    data: SystemData | null;
    image: string | null;
}

export interface SystemData {
    connections: Connection[];
    components: Component[];
    pointsOfAttack: PointOfAttack[];
    connectionPoints: ConnectionPoint[];
    annotations?: Annotation[];
    defaultAnnotationColor?: string | null;
    lastAutoSaveDate: string;
}

interface BaseAnnotation {
    id: string;
    projectId: number;
    x: number;
    y: number;
    rotation?: number;
    stroke: string;
    strokeWidth: number;
    fill?: string;
}

interface RectAnnotation extends BaseAnnotation {
    type: "rect";
    width: number;
    height: number;
}

interface CircleAnnotation extends BaseAnnotation {
    type: "circle";
    radius: number;
}

interface LineAnnotation extends BaseAnnotation {
    type: "line";
    points: number[];
}

interface ArrowAnnotation extends BaseAnnotation {
    type: "arrow";
    points: number[];
}

interface FreehandAnnotation extends BaseAnnotation {
    type: "freehand";
    points: number[];
}

interface TextAnnotation extends BaseAnnotation {
    type: "text";
    width: number;
    height: number;
    text: string;
    fontSize?: number;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
}

export type Annotation =
    | RectAnnotation
    | CircleAnnotation
    | LineAnnotation
    | ArrowAnnotation
    | FreehandAnnotation
    | TextAnnotation;

export interface Connection {
    id: string;
    name: string;
    from: ConnectionAnchor;
    to: ConnectionAnchor;
    /**
     * array of connection point IDs
     */
    connectionPoints: string[];
    connectionPointsMeta: ConnectionPointMeta[];
    waypoints: number[];
    recalculate: boolean;
    projectId: number;
    pinned?: boolean;
}

interface ConnectionAnchor {
    /**
     * ID of the component this anchor is set on
     */
    id: string;
    /**
     * orientation of the anchor around the component
     */
    anchor: AnchorOrientation;
    /**
     * type of the component this anchor is set on
     */
    type: ComponentType | number;
}

export enum AnchorOrientation {
    left = "left",
    top = "top",
    right = "right",
    bottom = "bottom",
}

export enum ComponentType {
    users = "USERS",
    client = "CLIENT",
    server = "SERVER",
    database = "DATABASE",
    communicationInfrastructure = "COMMUNICATION_INFRASTRUCTURE",
}

interface ConnectionPointMeta {
    position: Coordinate;
    goesHorizontal: boolean;
    goesLeft: boolean;
    goesUp: boolean;
    pointOfAttack: PointOfAttack | null;
}

interface Coordinate {
    x: number;
    y: number;
}

export interface PointOfAttack {
    id: string;
    name: string | null;
    type: string;
    componentId: string | null;
    connectionId: string | null;
    projectId: number;
    connectionPointId: string | null;
    assets: number[];
}

export interface Component {
    id: string;
    name: string;
    description?: string;
    type: ComponentType | number;
    x: number;
    y: number;
    gridX: number;
    gridY: number;
    width: number;
    height: number;
    selected: boolean;
    projectId: number;
    symbol: string;
    number?: number;
}

export interface ConnectionPoint {
    id: string;
    name: string;
    connectionId: string;
    projectId: number;
}
