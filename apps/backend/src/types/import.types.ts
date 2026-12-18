import { Transform } from "class-transformer";
import { IsInt, IsOptional, IsPositive, Max } from "class-validator";
import { MAX_DATABASE_ID, PARAM_MUST_BE_INT_MESSAGE } from "#middlewares/input-validations/validator-messages.js";

const PLAIN_DIGITS = /^[1-9][0-9]*$/;

export class ImportProjectQuery {
    /** The catalog the user chose for a Legacy Export without one; it supplies the catalog name and language. */
    @IsOptional()
    // Number() also accepts "1e1", "0x1" and " 1", so the raw text is checked before it is converted; NaN fails IsInt.
    @Transform(({ obj }: { obj: { catalogId?: unknown } }) => {
        const raw = obj.catalogId;
        return typeof raw === "string" ? (PLAIN_DIGITS.test(raw) ? Number(raw) : Number.NaN) : raw;
    })
    @IsInt({ message: PARAM_MUST_BE_INT_MESSAGE("catalogId") })
    @IsPositive({ message: PARAM_MUST_BE_INT_MESSAGE("catalogId", " greater than 0") })
    @Max(MAX_DATABASE_ID, { message: PARAM_MUST_BE_INT_MESSAGE("catalogId", ` up to ${MAX_DATABASE_ID}`) })
    catalogId?: number;
}
