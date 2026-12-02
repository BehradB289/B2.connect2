import React, { useMemo, useState } from 'react';
import { Calculator, Code2, Send, Sigma } from 'lucide-react';
import type { CodePadState, RoomUser } from '../../shared/types';
import { formatLatexToUnicode, tokenizeCodeLine } from '../../shared/whiteboardMath';

interface CodeMathPodProps {
  selfUser: RoomUser;
  codePad: CodePadState;
  onUpdateCode: (patch: Partial<CodePadState>) => void;
  onSendFormulaToChat: (formula: string) => void;
  onInsertFormulaOnWhiteboard: (formula: string) => void;
}

export const CodeMathPod: React.FC<CodeMathPodProps> = ({
  selfUser,
  codePad,
  onUpdateCode,
  onSendFormulaToChat,
  onInsertFormulaOnWhiteboard,
}) => {
  const isStaff = selfUser.role === 'host' || selfUser.role === 'presenter';
  const canEditCode = isStaff || codePad.allowAllEdit;
  const [tab, setTab] = useState<'code' | 'math'>('code');
  const [latex, setLatex] = useState('\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}');
  const [calcExpr, setCalcExpr] = useState('');
  const [calcResult, setCalcResult] = useState('0');

  const lines = useMemo(() => codePad.code.split('\n'), [codePad.code]);
  const formattedFormula = useMemo(() => formatLatexToUnicode(latex), [latex]);

  // Safe arithmetic calculator evaluator (strictly digits, operators, Math functions)
  const evaluateCalc = (expr: string) => {
    const clean = expr.replace(/\s+/g, '');
    if (!clean) {
      setCalcResult('0');
      return;
    }
    if (!/^[0-9+\-*/().^π√a-z]+$/i.test(clean)) {
      setCalcResult('خطا');
      return;
    }
    try {
      const normalized = clean
        .replace(/π/g, String(Math.PI))
        .replace(/sin\(/g, 'Math.sin(')
        .replace(/cos\(/g, 'Math.cos(')
        .replace(/tan\(/g, 'Math.tan(')
        .replace(/sqrt\(/g, 'Math.sqrt(')
        .replace(/log\(/g, 'Math.log10(')
        .replace(/\^/g, '**');
      const val = Function(`"use strict"; return (${normalized});`)() as number;
      if (typeof val === 'number' && Number.isFinite(val)) {
        setCalcResult(String(Number(val.toFixed(6))));
      } else {
        setCalcResult('خطا');
      }
    } catch {
      setCalcResult('خطا');
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#16100D]">
      {/* Tab switcher */}
      <div className="flex items-center justify-between border-b border-[#D4A373]/15 bg-[#1C1410]/90 px-2.5 py-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTab('code')}
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
              tab === 'code' ? 'bg-[#D4A373] text-[#140E0B]' : 'text-[#B8A69B] hover:text-[#F5EBE0]'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>کد ادیتور اشتراکی</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('math')}
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
              tab === 'math' ? 'bg-[#D4A373] text-[#140E0B]' : 'text-[#B8A69B] hover:text-[#F5EBE0]'
            }`}
          >
            <Sigma className="h-3.5 w-3.5" />
            <span>فرمول‌نویس و ماشین‌حساب</span>
          </button>
        </div>

        {tab === 'code' && (
          <div className="flex items-center gap-2 text-[11px]">
            {isStaff && (
              <label className="flex items-center gap-1 text-[#B8A69B]">
                <input
                  type="checkbox"
                  checked={codePad.allowAllEdit}
                  onChange={(e) => onUpdateCode({ allowAllEdit: e.target.checked })}
                  className="accent-[#D4A373]"
                />
                <span>ویرایش همه</span>
              </label>
            )}
            <select
              aria-label="زبان برنامه‌نویسی"
              disabled={!canEditCode}
              value={codePad.language}
              onChange={(e) =>
                onUpdateCode({ language: e.target.value as CodePadState['language'] })
              }
              className="rounded border border-[#D4A373]/20 bg-[#140E0B] px-1.5 py-0.5 text-[11px] text-[#F5EBE0]"
            >
              <option value="javascript">JavaScript</option>
              <option value="python">Python</option>
              <option value="cpp">C++</option>
              <option value="html">HTML</option>
              <option value="css">CSS</option>
            </select>
          </div>
        )}
      </div>

      {tab === 'code' ? (
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[#D4A373]/15 md:grid-cols-2 md:divide-x md:divide-x-reverse md:divide-y-0">
          {/* Editable code textarea */}
          <textarea
            dir="ltr"
            spellCheck={false}
            readOnly={!canEditCode}
            value={codePad.code}
            onChange={(e) => onUpdateCode({ code: e.target.value })}
            className="min-h-[140px] resize-none bg-[#120C09] p-3 font-mono text-xs leading-6 text-[#F5EBE0] outline-none"
          />

          {/* Safe Syntax Highlighted Preview */}
          <div
            dir="ltr"
            className="min-h-[140px] overflow-auto bg-[#16100D] p-3 font-mono text-xs leading-6"
          >
            {lines.map((line, idx) => (
              <div key={idx} className="flex gap-3">
                <span className="w-6 shrink-0 select-none text-right tabular-nums text-[#B8A69B]/40">
                  {idx + 1}
                </span>
                <span className="whitespace-pre-wrap break-all">
                  {tokenizeCodeLine(line).map((tok, ti) => (
                    <span
                      key={ti}
                      className={
                        tok.type === 'keyword'
                          ? 'font-semibold text-[#D4A373]'
                          : tok.type === 'string'
                            ? 'text-[#6B9080]'
                            : tok.type === 'number'
                              ? 'text-[#E09F3E]'
                              : tok.type === 'comment'
                                ? 'italic text-[#B8A69B]/60'
                                : 'text-[#F5EBE0]'
                      }
                    >
                      {tok.text}
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 md:grid-cols-2">
          {/* LaTeX Formula Previewer */}
          <div className="flex flex-col gap-2 rounded-xl border border-[#D4A373]/15 bg-[#1C1410] p-3">
            <div className="text-xs font-semibold text-[#D4A373]">فرمول‌نویس LaTeX</div>
            <input
              dir="ltr"
              type="text"
              value={latex}
              onChange={(e) => setLatex(e.target.value)}
              className="rounded border border-[#D4A373]/25 bg-[#140E0B] px-2.5 py-1.5 font-mono text-xs text-[#F5EBE0]"
            />
            <div className="flex flex-wrap gap-1">
              {['\\frac{a}{b}', '\\sqrt{x}', '\\sum_{i=1}^n', '\\int', '\\pi', '\\theta', '\\Delta', 'x^2'].map(
                (snip) => (
                  <button
                    key={snip}
                    type="button"
                    onClick={() => setLatex((l) => `${l} ${snip}`)}
                    className="rounded bg-[#261B16] px-1.5 py-0.5 font-mono text-[10px] text-[#B8A69B] hover:text-[#F5EBE0]"
                  >
                    {formatLatexToUnicode(snip)}
                  </button>
                )
              )}
            </div>
            <div
              dir="ltr"
              className="flex min-h-[56px] items-center justify-center rounded-lg border border-[#D4A373]/15 bg-[#140E0B] px-3 py-2 font-mono text-base text-[#F5EBE0]"
            >
              {formattedFormula || 'پیش‌نمایش فرمول'}
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onSendFormulaToChat(`$${latex}$`)}
                className="flex flex-1 items-center justify-center gap-1 rounded bg-[#D4A373] py-1.5 text-[11px] font-semibold text-[#140E0B]"
              >
                <Send className="h-3 w-3" />
                <span>ارسال در چت</span>
              </button>
              <button
                type="button"
                onClick={() => onInsertFormulaOnWhiteboard(formattedFormula)}
                className="flex-1 rounded bg-[#261B16] py-1.5 text-[11px] text-[#F5EBE0] hover:bg-[#8C5A3C]"
              >
                درج روی تخته
              </button>
            </div>
          </div>

          {/* Engineering Calculator */}
          <div className="flex flex-col gap-2 rounded-xl border border-[#D4A373]/15 bg-[#1C1410] p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#D4A373]">
              <Calculator className="h-3.5 w-3.5" />
              <span>ماشین‌حساب مهندسی</span>
            </div>
            <input
              dir="ltr"
              type="text"
              value={calcExpr}
              onChange={(e) => {
                setCalcExpr(e.target.value);
                evaluateCalc(e.target.value);
              }}
              placeholder="مثلاً: sin(1.57) + sqrt(16) * 2"
              className="rounded border border-[#D4A373]/25 bg-[#140E0B] px-2.5 py-1.5 font-mono text-xs text-[#F5EBE0]"
            />
            <div
              dir="ltr"
              className="rounded-lg bg-[#140E0B] px-3 py-2 text-right font-mono text-lg font-bold tabular-nums text-[#E09F3E]"
            >
              = {calcResult}
            </div>
            <div className="grid grid-cols-4 gap-1 font-mono text-xs">
              {['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', 'π', '+', 'sin(', 'cos(', 'sqrt(', 'C'].map(
                (btn) => (
                  <button
                    key={btn}
                    type="button"
                    onClick={() => {
                      if (btn === 'C') {
                        setCalcExpr('');
                        setCalcResult('0');
                      } else {
                        const next = calcExpr + btn;
                        setCalcExpr(next);
                        evaluateCalc(next);
                      }
                    }}
                    className="rounded bg-[#261B16] py-1.5 text-[#F5EBE0] hover:bg-[#D4A373] hover:text-[#140E0B]"
                  >
                    {btn}
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
