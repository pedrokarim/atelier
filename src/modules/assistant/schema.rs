//! Vérification des arguments d'un outil contre son schéma JSON.
//!
//! Seule la partie du standard dont le catalogue se sert : types, `enum`,
//! bornes, `required`, `additionalProperties: false`, tableaux. Un argument
//! que le schéma ne prévoit pas est refusé avant d'atteindre un module.

use serde_json::Value;

pub fn validate(schema: &Value, value: &Value) -> Result<(), String> {
    check(schema, value, "arguments")
}

fn type_matches(kind: &str, value: &Value) -> bool {
    match kind {
        "object" => value.is_object(),
        "array" => value.is_array(),
        "string" => value.is_string(),
        "boolean" => value.is_boolean(),
        "integer" => value.is_i64() || value.is_u64(),
        "number" => value.is_number(),
        "null" => value.is_null(),
        _ => false,
    }
}

fn check(schema: &Value, value: &Value, at: &str) -> Result<(), String> {
    if let Some(kind) = schema.get("type").and_then(Value::as_str)
        && !type_matches(kind, value)
    {
        return Err(format!("{at} : {kind} attendu"));
    }

    if let Some(allowed) = schema.get("enum").and_then(Value::as_array)
        && !allowed.contains(value)
    {
        return Err(format!("{at} : valeur non prévue"));
    }

    if let Some(number) = value.as_f64() {
        if let Some(minimum) = schema.get("minimum").and_then(Value::as_f64)
            && number < minimum
        {
            return Err(format!("{at} : au moins {minimum}"));
        }
        if let Some(maximum) = schema.get("maximum").and_then(Value::as_f64)
            && number > maximum
        {
            return Err(format!("{at} : au plus {maximum}"));
        }
    }

    if let Some(text) = value.as_str() {
        let length = text.chars().count() as u64;
        if let Some(minimum) = schema.get("minLength").and_then(Value::as_u64)
            && length < minimum
        {
            return Err(format!("{at} : texte trop court"));
        }
        if let Some(maximum) = schema.get("maxLength").and_then(Value::as_u64)
            && length > maximum
        {
            return Err(format!("{at} : texte trop long"));
        }
    }

    if let Some(items) = value.as_array() {
        if let Some(maximum) = schema.get("maxItems").and_then(Value::as_u64)
            && items.len() as u64 > maximum
        {
            return Err(format!("{at} : au plus {maximum} éléments"));
        }
        if let Some(minimum) = schema.get("minItems").and_then(Value::as_u64)
            && (items.len() as u64) < minimum
        {
            return Err(format!("{at} : au moins {minimum} élément(s)"));
        }
        if let Some(item_schema) = schema.get("items") {
            for (index, item) in items.iter().enumerate() {
                check(item_schema, item, &format!("{at}[{index}]"))?;
            }
        }
    }

    if let Some(object) = value.as_object() {
        let properties = schema.get("properties").and_then(Value::as_object);
        if let Some(required) = schema.get("required").and_then(Value::as_array) {
            for name in required.iter().filter_map(Value::as_str) {
                if !object.contains_key(name) {
                    return Err(format!("{at} : « {name} » manquant"));
                }
            }
        }
        let closed = schema.get("additionalProperties") == Some(&Value::Bool(false));
        for (name, item) in object {
            match properties.and_then(|properties| properties.get(name)) {
                Some(property) => check(property, item, &format!("{at}.{name}"))?,
                None if closed => return Err(format!("{at} : « {name} » non prévu")),
                None => {}
            }
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn budget() -> Value {
        json!({
            "type": "object",
            "properties": {
                "app": { "type": "string", "minLength": 1 },
                "minutes": { "type": "integer", "minimum": 1, "maximum": 1440 },
                "action": { "enum": ["notify", "close"] }
            },
            "required": ["app", "minutes"],
            "additionalProperties": false
        })
    }

    #[test]
    fn accepts_valid_arguments() {
        assert!(validate(&budget(), &json!({ "app": "steam", "minutes": 120 })).is_ok());
        assert!(
            validate(
                &budget(),
                &json!({ "app": "steam", "minutes": 1, "action": "close" })
            )
            .is_ok()
        );
    }

    #[test]
    fn refuses_what_the_schema_does_not_allow() {
        assert!(validate(&budget(), &json!({ "app": "steam" })).is_err());
        assert!(validate(&budget(), &json!({ "app": "steam", "minutes": 0 })).is_err());
        assert!(validate(&budget(), &json!({ "app": "steam", "minutes": 2.5 })).is_err());
        assert!(
            validate(
                &budget(),
                &json!({ "app": "steam", "minutes": 5, "action": "delete" })
            )
            .is_err()
        );
        assert!(
            validate(
                &budget(),
                &json!({ "app": "steam", "minutes": 5, "path": "c:\\" })
            )
            .is_err()
        );
        assert!(validate(&budget(), &json!("steam")).is_err());
    }
}
