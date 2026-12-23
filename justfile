set windows-shell := ["pwsh", "-NoProfile", "-Command"]

# Validate and type-check the panel, then run its tests
check:
    claude plugin validate . --strict
    claude plugin test .
