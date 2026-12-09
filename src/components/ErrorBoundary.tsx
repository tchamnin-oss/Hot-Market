import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'เกิดข้อผิดพลาดที่ไม่คาดคิด',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught app error:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      let friendly = 'ระบบไม่สามารถเชื่อมต่อหรือบันทึกข้อมูลได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง';
      if (this.state.message.includes('Quota exceeded')) {
        friendly = 'โควต้าการใช้งานฐานข้อมูลวันนี้เต็มแล้ว โควต้าจะรีเซ็ตใหม่ในวันถัดไป';
      } else if (this.state.message.includes('Missing or insufficient permissions')) {
        friendly = 'ไม่มีสิทธิ์เข้าถึงข้อมูลนี้ กรุณาเข้าสู่ระบบใหม่อีกครั้ง';
      }

      return (
        <div className="min-h-screen bg-[#F6F7F6] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-zinc-200 rounded-xl p-8 text-center">
            <h2 className="font-display text-xl font-semibold text-zinc-900 mb-2">
              เกิดข้อผิดพลาดในการทำงาน
            </h2>
            <p className="text-sm text-zinc-600 mb-6 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
            >
              โหลดหน้าใหม่
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
