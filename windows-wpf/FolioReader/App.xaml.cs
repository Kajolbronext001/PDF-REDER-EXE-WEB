using System.Windows;

namespace FolioReader;

public partial class App : Application
{
    public void ApplyTheme(bool isDark)
    {
        var merged = Resources.MergedDictionaries;
        merged.Clear();
        string source = isDark ? "Themes/DarkTheme.xaml" : "Themes/LightTheme.xaml";
        merged.Add(new ResourceDictionary { Source = new Uri(source, UriKind.Relative) });
    }
}
