import { useEffect, useState } from 'react';
import { Check, Copy, Download, FileCode, FolderGit2, Info } from 'lucide-react';
import type { WpfFileEntry } from '../types/reader';

export function WindowsBuildView() {
  const [files, setFiles] = useState<WpfFileEntry[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/wpf-files')
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load WPF project files.');
        return res.json();
      })
      .then((data: { files: WpfFileEntry[] }) => {
        if (!active) return;
        setFiles(data.files || []);
        const defaultFile =
          data.files.find((f) => f.path.includes('build-windows-exe.yml')) ||
          data.files.find((f) => f.path.endsWith('ColorFilterProcessor.cs')) ||
          data.files[0];
        if (defaultFile) setSelectedPath(defaultFile.path);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load project.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedFile = files.find((f) => f.path === selectedPath);

  const handleCopy = async () => {
    if (!selectedFile) return;
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <main className="flex-1 overflow-y-auto px-6 lg:px-10 py-8">
      <div className="max-w-[1160px] mx-auto space-y-8">
        {/* Top Action Hero */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-2 max-w-2xl">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              Windows 11 x64 WPF Project & EXE Builder
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              The complete C# .NET 8 WPF desktop application, Inno Setup 6 script, and automated GitHub Actions
              cloud workflow are bundled right here to produce the standalone <span className="font-mono text-slate-800 dark:text-slate-200">PDFReader_Setup.exe</span> installer.
            </p>
          </div>

          <a
            href="/api/download-wpf-project"
            download="FolioReader-WPF-Net8-Project.zip"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Download WPF Project (.zip)
          </a>
        </div>

        {/* Transparent Cloud Build Notice */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] flex items-start gap-3">
          <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            <span className="font-semibold text-slate-900 dark:text-slate-100">Why the EXE compiles on GitHub Actions: </span>
            This live preview runs inside a Linux cloud container, which cannot natively compile Windows WPF binaries or
            run Inno Setup 6. Pushing the bundled project to a free GitHub repository triggers Microsoft&apos;s free{' '}
            <span className="font-mono text-xs">windows-latest</span> runner automatically—requiring zero Visual Studio
            installs and zero command-line work on your PC.
          </div>
        </div>

        {/* 3-Step Cloud Build Checklist */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          {[
            {
              step: '01',
              title: 'Upload or Sync to GitHub',
              body: 'Download the ZIP above (or connect this workspace to GitHub). Every project file and the automated workflow at .github/workflows/build-windows-exe.yml are already in place.',
            },
            {
              step: '02',
              title: 'Windows Runner Builds Free',
              body: 'GitHub Actions boots a clean Windows runner, restores Docnet.Core and PdfPig, publishes self-contained win-x64 binaries, and packages them with Inno Setup 6.',
            },
            {
              step: '03',
              title: 'Download PDFReader_Setup.exe',
              body: 'Open the completed workflow run under Actions and download PDFReader_Setup-win-x64. Run PDFReader_Setup.exe on Windows 11 for offline reading immediately.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] space-y-2"
            >
              <div className="font-mono text-xs font-medium text-blue-700 dark:text-blue-400">
                Step {item.step}
              </div>
              <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">
                {item.title}
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {item.body}
              </p>
            </div>
          ))}
        </section>

        {/* Live Source Project Explorer */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <FolderGit2 className="w-4 h-4 text-slate-500" />
              Source Project Explorer
              <span className="font-normal text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                · {files.length} files
              </span>
            </div>

            {selectedFile && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy File'}
              </button>
            )}
          </div>

          {loading ? (
            <div className="p-8 text-sm text-slate-500 dark:text-slate-400">Loading project source files...</div>
          ) : error ? (
            <div className="p-8 text-sm text-rose-600 dark:text-rose-400">{error}</div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] min-h-[460px] max-h-[600px]">
              <div className="border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 overflow-y-auto p-2 space-y-0.5">
                {files.map((file) => {
                  const active = file.path === selectedPath;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => setSelectedPath(file.path)}
                      className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-left text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <FileCode className="w-3.5 h-3.5 shrink-0 opacity-70" />
                      <span className="truncate font-mono">{file.path}</span>
                    </button>
                  );
                })}
              </div>

              <div className="overflow-auto bg-slate-50 dark:bg-[#0B0E14] p-4">
                {selectedFile && (
                  <>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 pb-3 mb-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span>{selectedFile.path}</span>
                      <span className="tabular-nums">{selectedFile.size.toLocaleString()} bytes</span>
                    </div>
                    <pre className="text-xs leading-relaxed font-mono text-slate-800 dark:text-slate-200 whitespace-pre overflow-x-auto">
                      {selectedFile.content}
                    </pre>
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
