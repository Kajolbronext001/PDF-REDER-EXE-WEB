using System.ComponentModel;
using System.Windows;
using System.Windows.Input;
using System.Windows.Threading;
using FolioReader.ViewModels;

namespace FolioReader;

public partial class MainWindow : Window
{
    private readonly MainViewModel _viewModel;
    private readonly DispatcherTimer _autoScrollTimer;
    private int _scrollDirection; // 0 = stopped, 1 = forward, -1 = reverse

    public MainWindow()
    {
        InitializeComponent();
        _viewModel = new MainViewModel();
        DataContext = _viewModel;

        _autoScrollTimer = new DispatcherTimer
        {
            Interval = TimeSpan.FromMilliseconds(16)
        };
        _autoScrollTimer.Tick += AutoScrollTimer_Tick;

        _viewModel.PropertyChanged += ViewModel_PropertyChanged;
    }

    private void ViewModel_PropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(MainViewModel.IsFullscreen))
        {
            if (_viewModel.IsFullscreen)
            {
                WindowStyle = WindowStyle.None;
                WindowState = WindowState.Maximized;
            }
            else
            {
                WindowStyle = WindowStyle.SingleBorderWindow;
                WindowState = WindowState.Normal;
            }
        }
    }

    private void AutoScrollTimer_Tick(object? sender, EventArgs e)
    {
        if (_scrollDirection == 0 || !_viewModel.IsReadingView)
        {
            _autoScrollTimer.Stop();
            return;
        }

        double delta = _viewModel.AutoScrollSpeed * 0.016 * _scrollDirection;
        double nextOffset = ReaderScrollViewer.VerticalOffset + delta;

        if (_scrollDirection > 0 && nextOffset >= ReaderScrollViewer.ScrollableHeight)
        {
            if (_viewModel.CurrentPage < _viewModel.TotalPages)
            {
                _viewModel.NavigateToPage(_viewModel.CurrentPage + 1);
                ReaderScrollViewer.ScrollToVerticalOffset(0);
            }
            else
            {
                StopAutoScroll();
            }
            return;
        }

        if (_scrollDirection < 0 && nextOffset <= 0)
        {
            if (_viewModel.CurrentPage > 1)
            {
                _viewModel.NavigateToPage(_viewModel.CurrentPage - 1);
                ReaderScrollViewer.ScrollToBottom();
            }
            else
            {
                StopAutoScroll();
            }
            return;
        }

        ReaderScrollViewer.ScrollToVerticalOffset(nextOffset);
    }

    private void StartScrollForward_Click(object sender, RoutedEventArgs e)
    {
        _scrollDirection = 1;
        _autoScrollTimer.Start();
    }

    private void StartScrollReverse_Click(object sender, RoutedEventArgs e)
    {
        _scrollDirection = -1;
        _autoScrollTimer.Start();
    }

    private void StopAutoScroll_Click(object sender, RoutedEventArgs e) => StopAutoScroll();

    private void StopAutoScroll()
    {
        _scrollDirection = 0;
        _autoScrollTimer.Stop();
    }

    private void MainWindow_KeyDown(object sender, KeyEventArgs e)
    {
        bool ctrl = (Keyboard.Modifiers & ModifierKeys.Control) == ModifierKeys.Control;

        if (ctrl && e.Key == Key.D) { _viewModel.ToggleOriginalDark(); e.Handled = true; return; }
        if (ctrl && e.Key == Key.O) { _viewModel.OpenPdfDialog(); e.Handled = true; return; }
        if (ctrl && e.Key == Key.B) { _viewModel.ToggleCurrentPageBookmark(); e.Handled = true; return; }
        if (ctrl && e.Key == Key.F) { _viewModel.IsAppearanceOpen = true; e.Handled = true; return; }
        if (e.Key == Key.F11) { _viewModel.IsFullscreen = !_viewModel.IsFullscreen; e.Handled = true; return; }
        if (e.Key == Key.Escape && _viewModel.IsFullscreen) { _viewModel.IsFullscreen = false; e.Handled = true; return; }

        if (!_viewModel.IsReadingView) return;

        if (e.Key == Key.Right || e.Key == Key.PageDown) { _viewModel.NavigateToPage(_viewModel.CurrentPage + 1); e.Handled = true; }
        else if (e.Key == Key.Left || e.Key == Key.PageUp) { _viewModel.NavigateToPage(_viewModel.CurrentPage - 1); e.Handled = true; }
        else if (ctrl && (e.Key == Key.OemPlus || e.Key == Key.Add)) { _viewModel.SetZoom(_viewModel.ZoomFactor + 0.15); e.Handled = true; }
        else if (ctrl && (e.Key == Key.OemMinus || e.Key == Key.Subtract)) { _viewModel.SetZoom(_viewModel.ZoomFactor - 0.15); e.Handled = true; }
    }

    private void MainWindow_Closed(object? sender, EventArgs e)
    {
        StopAutoScroll();
        _viewModel.Dispose();
    }
}
