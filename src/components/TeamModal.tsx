import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { Check, Copy, Link2, LogIn, LogOut, Pencil, Trash2, Users, X } from 'lucide-react';
import type { TeamInfo, TeamMember } from '../types';
import { LIMITS, sanitizeInviteCode, sanitizeText } from '../utils/validation';

interface TeamModalProps {
  user: User | null;
  authReady: boolean;
  team: TeamInfo | null;
  members: TeamMember[];
  initialInviteCode?: string;
  onClose: () => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onCreateTeam: (opts: {
    teamName: string;
    displayName: string;
    importLocalData: boolean;
  }) => Promise<void>;
  onJoinTeam: (opts: { inviteCode: string; displayName: string }) => Promise<void>;
  onRenameTeam: (newName: string) => Promise<void>;
  onRemoveMember: (memberUid: string) => Promise<void>;
  onLeaveTeam: () => Promise<void>;
  onCopyInviteCode: (code: string) => Promise<void>;
  onCopyInviteLink: (code: string) => Promise<void>;
}

export function TeamModal({
  user,
  authReady,
  team,
  members,
  initialInviteCode = '',
  onClose,
  onSignIn,
  onSignOut,
  onCreateTeam,
  onJoinTeam,
  onRenameTeam,
  onRemoveMember,
  onLeaveTeam,
  onCopyInviteCode,
  onCopyInviteLink,
}: TeamModalProps) {
  const [mode, setMode] = useState<'create' | 'join'>(
    initialInviteCode ? 'join' : 'create',
  );
  const [teamName, setTeamName] = useState('ทีมครัวร้อน');
  const [displayName, setDisplayName] = useState(
    user?.displayName || user?.email?.split('@')[0] || '',
  );
  const [inviteCode, setInviteCode] = useState(sanitizeInviteCode(initialInviteCode));
  const [importLocal, setImportLocal] = useState(true);
  const [editingTeamName, setEditingTeamName] = useState(false);
  const [nextTeamName, setNextTeamName] = useState(team?.name ?? '');
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user && !displayName) {
      setDisplayName(user.displayName || user.email?.split('@')[0] || '');
    }
  }, [user, displayName]);

  const isOwner = Boolean(user && team && team.ownerId === user.uid);

  async function handleGoogleLogin() {
    setError('');
    setBusy(true);
    try {
      await onSignIn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        setError('ยกเลิกการเข้าสู่ระบบ');
      } else {
        setError('ไม่สามารถเข้าสู่ระบบด้วย Google ได้ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanTeam = sanitizeText(teamName, LIMITS.TEAM_NAME_MAX);
    const cleanUser = sanitizeText(displayName, LIMITS.DISPLAY_NAME_MAX);
    if (!cleanTeam) {
      setError('กรุณากรอกชื่อทีมครัว');
      return;
    }
    if (!cleanUser) {
      setError('กรุณากรอกชื่อของคุณที่จะแสดงให้เพื่อนร่วมทีมเห็น');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await onCreateTeam({
        teamName: cleanTeam,
        displayName: cleanUser,
        importLocalData: importLocal,
      });
    } catch {
      setError('ไม่สามารถสร้างทีมได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanCode = sanitizeInviteCode(inviteCode);
    const cleanUser = sanitizeText(displayName, LIMITS.DISPLAY_NAME_MAX);
    if (cleanCode.length < 6) {
      setError('กรุณากรอกรหัสทีมให้ครบอย่างน้อย 6 ตัวอักษร');
      return;
    }
    if (!cleanUser) {
      setError('กรุณากรอกชื่อของคุณที่จะแสดงให้เพื่อนร่วมทีมเห็น');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await onJoinTeam({ inviteCode: cleanCode, displayName: cleanUser });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'INVITE_NOT_FOUND' || msg === 'INVALID_INVITE_CODE') {
        setError('ไม่พบรหัสทีมนี้ กรุณาตรวจสอบรหัสเชิญกับหัวหน้าทีมอีกครั้ง');
      } else {
        setError('ไม่สามารถเข้าร่วมทีมได้ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRenameSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = sanitizeText(nextTeamName, LIMITS.TEAM_NAME_MAX);
    if (!clean) return;
    setBusy(true);
    try {
      await onRenameTeam(clean);
      setEditingTeamName(false);
    } catch {
      setError('ไม่สามารถเปลี่ยนชื่อทีมได้');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="team-modal-title"
    >
      <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-emerald-800 shrink-0" />
            <h2 id="team-modal-title" className="font-display text-lg font-semibold text-zinc-900">
              ใช้งานร่วมกันในทีม
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-2 text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-6 py-5 space-y-5">
          {error && (
            <div className="px-3.5 py-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {!authReady ? (
            <p className="text-sm text-zinc-500 py-8 text-center">
              กำลังตรวจสอบสถานะบัญชี...
            </p>
          ) : !user ? (
            <div className="space-y-4">
              <p className="text-sm text-zinc-700 leading-relaxed">
                เข้าสู่ระบบด้วยบัญชี Google เพื่อสร้างทีมครัวหรือเข้าร่วมทีมด้วยรหัสเชิญ
                สมาชิกทุกคนจะเห็นรายการวัตถุดิบ ใบสั่งตลาดประจำวัน และประวัติใบสั่งอัปเดตตรงกันแบบเรียลไทม์
              </p>

              {initialInviteCode && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-950">
                  คุณเปิดลิงก์เชิญเข้าร่วมทีมรหัส{' '}
                  <span className="font-mono font-bold">{sanitizeInviteCode(initialInviteCode)}</span>{' '}
                  กรุณาเข้าสู่ระบบเพื่อเข้าร่วมทีม
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleLogin}
                className="w-full h-11 px-4 flex items-center justify-center gap-2 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-zinc-300 rounded-lg transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{busy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google'}</span>
              </button>

              <p className="text-xs text-zinc-500 leading-relaxed">
                รายการที่บันทึกไว้ในเครื่องนี้ยังคงอยู่ครบถ้วน และสามารถนำเข้าสู่ทีมได้เมื่อสร้างทีมใหม่
              </p>
            </div>
          ) : !team ? (
            <div className="space-y-5">
              {/* Signed-in user bar */}
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-zinc-100 text-xs text-zinc-600">
                <div className="min-w-0">
                  <span className="text-zinc-400">บัญชีที่ใช้งาน: </span>
                  <span className="font-medium text-zinc-900 truncate">
                    {user.displayName || user.email}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1 text-zinc-500 hover:text-rose-700 cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>ออกจากระบบ</span>
                </button>
              </div>

              {/* Segmented mode switch */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setMode('create');
                    setError('');
                  }}
                  className={`py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer ${
                    mode === 'create'
                      ? 'bg-white text-zinc-900 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  สร้างทีมใหม่
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('join');
                    setError('');
                  }}
                  className={`py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer ${
                    mode === 'join'
                      ? 'bg-white text-zinc-900 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  เข้าร่วมทีมด้วยรหัส
                </button>
              </div>

              {mode === 'create' ? (
                <form onSubmit={handleCreateSubmit} className="space-y-4">
                  <div>
                    <label htmlFor="team-name-input" className="block text-sm font-medium text-zinc-800 mb-1.5">
                      ชื่อทีม / ชื่อครัว <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="team-name-input"
                      type="text"
                      required
                      maxLength={LIMITS.TEAM_NAME_MAX}
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                      placeholder="เช่น ครัวร้อน สาขาหลัก"
                      className="w-full h-11 px-3.5 text-sm bg-white border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
                    />
                  </div>

                  <div>
                    <label htmlFor="creator-display-name" className="block text-sm font-medium text-zinc-800 mb-1.5">
                      ชื่อเล่น / ชื่อผู้ใช้งาน <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="creator-display-name"
                      type="text"
                      required
                      maxLength={LIMITS.DISPLAY_NAME_MAX}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="เช่น เชฟต้น, พี่แอน"
                      className="w-full h-11 px-3.5 text-sm bg-white border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-zinc-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={importLocal}
                      onChange={(e) => setImportLocal(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded accent-emerald-800 shrink-0"
                    />
                    <span>
                      นำเข้าหมวดหมู่ วัตถุดิบ และใบสั่งวันนี้ที่เลือกไว้ในเครื่องนี้เข้าเป็นข้อมูลเริ่มต้นของทีม
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-11 px-4 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-zinc-300 rounded-lg transition-colors cursor-pointer"
                  >
                    {busy ? 'กำลังสร้างทีม...' : 'สร้างทีมและรับรหัสเชิญ'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleJoinSubmit} className="space-y-4">
                  <div>
                    <label htmlFor="join-code-input" className="block text-sm font-medium text-zinc-800 mb-1.5">
                      รหัสเชิญทีม <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="join-code-input"
                      type="text"
                      required
                      maxLength={LIMITS.INVITE_CODE_MAX}
                      value={inviteCode}
                      onChange={(e) => setInviteCode(sanitizeInviteCode(e.target.value))}
                      placeholder="เช่น AB12CD"
                      className="w-full h-11 px-3.5 text-base font-mono font-semibold tracking-widest uppercase bg-white border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
                    />
                  </div>

                  <div>
                    <label htmlFor="join-display-name" className="block text-sm font-medium text-zinc-800 mb-1.5">
                      ชื่อเล่น / ชื่อผู้ใช้งาน <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="join-display-name"
                      type="text"
                      required
                      maxLength={LIMITS.DISPLAY_NAME_MAX}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="เช่น ผู้ช่วยเชฟ, จัดซื้อ"
                      className="w-full h-11 px-3.5 text-sm bg-white border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-11 px-4 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-zinc-300 rounded-lg transition-colors cursor-pointer"
                  >
                    {busy ? 'กำลังเข้าร่วมทีม...' : 'เข้าร่วมทีม'}
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {/* Active Team Summary */}
              <div className="pb-4 border-b border-zinc-200">
                {editingTeamName ? (
                  <form onSubmit={handleRenameSubmit} className="flex items-center gap-2">
                    <input
                      type="text"
                      autoFocus
                      required
                      maxLength={LIMITS.TEAM_NAME_MAX}
                      value={nextTeamName}
                      onChange={(e) => setNextTeamName(e.target.value)}
                      className="flex-1 h-9 px-3 text-sm bg-white border border-zinc-300 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="h-9 px-3 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg cursor-pointer"
                    >
                      บันทึก
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTeamName(false)}
                      className="h-9 px-3 text-xs font-medium text-zinc-600 bg-zinc-100 hover:bg-zinc-200 rounded-lg cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                  </form>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-lg font-semibold text-zinc-900 truncate">
                          {team.name}
                        </h3>
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => {
                              setNextTeamName(team.name);
                              setEditingTeamName(true);
                            }}
                            aria-label="แก้ไขชื่อทีม"
                            className="p-1 text-zinc-400 hover:text-emerald-900 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-emerald-800 mt-0.5">
                        ซิงค์ข้อมูลอัตโนมัติแบบเรียลไทม์ทั้งทีม · {members.length} คน
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Invite Code & Share Link */}
              <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 space-y-3">
                <div>
                  <p className="text-xs font-medium text-zinc-500">
                    รหัสเชิญเพื่อนร่วมทีม
                  </p>
                  <p className="font-mono text-2xl font-bold tracking-[0.2em] text-zinc-900 mt-1 tabular-nums">
                    {team.inviteCode}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onCopyInviteCode(team.inviteCode);
                      setCopiedType('code');
                      setTimeout(() => setCopiedType(null), 2000);
                    }}
                    className="h-9 px-3 flex items-center justify-center gap-1.5 text-xs font-medium text-zinc-800 bg-white border border-zinc-200 hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer"
                  >
                    {copiedType === 'code' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        <span>คัดลอกรหัสแล้ว</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>คัดลอกรหัส</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onCopyInviteLink(team.inviteCode);
                      setCopiedType('link');
                      setTimeout(() => setCopiedType(null), 2000);
                    }}
                    className="h-9 px-3 flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors cursor-pointer"
                  >
                    {copiedType === 'link' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>คัดลอกลิงก์แล้ว</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5" />
                        <span>คัดลอกลิงก์เชิญ</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Member List */}
              <div>
                <h4 className="text-xs font-semibold text-zinc-600 mb-2">
                  สมาชิกในทีม ({members.length})
                </h4>
                <ul className="divide-y divide-zinc-100 border border-zinc-200 rounded-xl overflow-hidden">
                  {members.map((m) => {
                    const isSelf = m.userId === user.uid;
                    return (
                      <li
                        key={m.userId}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-zinc-900 truncate">
                            {m.displayName}
                            {isSelf ? ' (คุณ)' : ''}
                          </p>
                          <p className="text-xs text-zinc-500">
                            {m.role === 'owner' ? 'หัวหน้าทีม' : 'สมาชิก'}
                          </p>
                        </div>
                        {isOwner && !isSelf && (
                          <button
                            type="button"
                            onClick={() => onRemoveMember(m.userId)}
                            title={`นำ ${m.displayName} ออกจากทีม`}
                            aria-label={`นำ ${m.displayName} ออกจากทีม`}
                            className="p-1.5 text-zinc-400 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Leave Team / Sign Out */}
              {confirmLeave ? (
                <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-rose-900">
                    ยืนยันออกจากทีม &ldquo;{team.name}&rdquo; และกลับไปใช้ข้อมูลในเครื่อง?
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmLeave(false)}
                      className="px-2.5 py-1 text-xs bg-white border border-zinc-200 text-zinc-700 rounded cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onLeaveTeam();
                          setConfirmLeave(false);
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-2.5 py-1 text-xs bg-rose-700 hover:bg-rose-800 text-white rounded cursor-pointer"
                    >
                      ออกจากทีม
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pt-2 border-t border-zinc-100 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setConfirmLeave(true)}
                    className="text-xs font-medium text-rose-700 hover:underline cursor-pointer"
                  >
                    ออกจากทีมนี้
                  </button>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>ออกจากระบบ Google</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
