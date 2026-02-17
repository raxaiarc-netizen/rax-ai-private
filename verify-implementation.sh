#!/bin/bash

echo "🔍 Verifying TypeScript Validation Implementation..."
echo ""

cd "/Users/chiragpanchal/Downloads/Rax.diy-main copy 16"

# Check each file
echo "1. Checking app/types/actions.ts..."
if grep -q "'validate'" app/types/actions.ts; then
    echo "   ✅ Validate action type found"
else
    echo "   ❌ Validate action type NOT found"
fi

echo ""
echo "2. Checking app/lib/runtime/message-parser.ts..."
if grep -q "'validate'" app/lib/runtime/message-parser.ts; then
    echo "   ✅ Message parser updated"
else
    echo "   ❌ Message parser NOT updated"
fi

echo ""
echo "3. Checking app/lib/runtime/action-runner.ts..."
if grep -q "#runValidateAction" app/lib/runtime/action-runner.ts; then
    echo "   ✅ Validation handler found"
else
    echo "   ❌ Validation handler NOT found"
fi

if grep -q "case 'validate':" app/lib/runtime/action-runner.ts; then
    echo "   ✅ Case statement found"
else
    echo "   ❌ Case statement NOT found"
fi

echo ""
echo "4. Checking app/lib/common/prompts/prompts.ts..."
if grep -q "typescript_validation" app/lib/common/prompts/prompts.ts; then
    echo "   ✅ Validation prompts found"
else
    echo "   ❌ Validation prompts NOT found"
fi

echo ""
echo "5. Checking for TypeScript compilation..."
npm run typecheck 2>&1 | grep -E "error TS" | head -5

echo ""
echo "========================================="
echo "NEXT STEPS:"
echo "========================================="
echo ""
echo "1. RESTART your dev server:"
echo "   npm run dev"
echo ""
echo "2. Open Rax in browser"
echo ""
echo "3. Start a NEW chat"
echo ""
echo "4. Ask: 'Create a React counter with TypeScript'"
echo ""
echo "5. Watch for <raxAction type=\"validate\">"
echo ""
echo "6. Check browser console for validation logs"
echo ""
